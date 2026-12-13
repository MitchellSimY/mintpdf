//! Streams a chat completion from llama-server (OpenAI-compatible API).

use futures_util::StreamExt;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use tokio_util::sync::CancellationToken;

#[derive(Clone, Debug, Deserialize, Serialize)]
pub struct ChatMessage {
    pub role: String,
    pub content: String,
}

#[derive(Clone, Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatOptions {
    pub max_tokens: Option<u32>,
    pub temperature: Option<f32>,
}

/// Sent to the UI while an answer streams in.
#[derive(Clone, Debug, Serialize, PartialEq)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum ChatEvent {
    Token {
        text: String,
    },
    #[serde(rename_all = "camelCase")]
    Done {
        prompt_tokens: Option<u64>,
        completion_tokens: Option<u64>,
        tokens_per_second: Option<f64>,
        /// "stop" (finished), "length" (hit max tokens), or "cancelled".
        finish_reason: Option<String>,
    },
    Error {
        message: String,
    },
}

/// Collects server-sent-event `data:` payloads from a byte stream that may split
/// lines anywhere.
#[derive(Default)]
pub struct SseParser {
    buffer: String,
}

impl SseParser {
    pub fn push(&mut self, bytes: &[u8]) -> Vec<String> {
        self.buffer.push_str(&String::from_utf8_lossy(bytes));
        let mut events = Vec::new();
        while let Some(end) = self.buffer.find('\n') {
            let line: String = self.buffer.drain(..=end).collect();
            let line = line.trim_end_matches(['\r', '\n']);
            if let Some(data) = line.strip_prefix("data:") {
                events.push(data.trim_start().to_string());
            }
        }
        events
    }
}

#[derive(Default, Debug, PartialEq)]
pub struct Summary {
    pub prompt_tokens: Option<u64>,
    pub completion_tokens: Option<u64>,
    pub tokens_per_second: Option<f64>,
    pub finish_reason: Option<String>,
}

/// Reads one streamed chunk: returns new text (if any) and updates the summary.
pub fn read_chunk(chunk: &Value, summary: &mut Summary) -> Option<String> {
    if let Some(reason) = chunk
        .pointer("/choices/0/finish_reason")
        .and_then(Value::as_str)
    {
        summary.finish_reason = Some(reason.to_string());
    }
    if let Some(usage) = chunk.get("usage").filter(|u| !u.is_null()) {
        summary.prompt_tokens = usage.get("prompt_tokens").and_then(Value::as_u64);
        summary.completion_tokens = usage.get("completion_tokens").and_then(Value::as_u64);
    }
    if let Some(speed) = chunk
        .pointer("/timings/predicted_per_second")
        .and_then(Value::as_f64)
    {
        summary.tokens_per_second = Some(speed);
    }
    chunk
        .pointer("/choices/0/delta/content")
        .and_then(Value::as_str)
        .filter(|s| !s.is_empty())
        .map(str::to_string)
}

/// Streams an answer. `on_event` receives tokens, then exactly one Done or Error.
pub async fn stream_chat(
    base_url: &str,
    api_key: &str,
    messages: &[ChatMessage],
    options: &ChatOptions,
    cancel: &CancellationToken,
    mut on_event: impl FnMut(ChatEvent),
) {
    // Qwen 3.5's recommended settings for direct (non-thinking) answers.
    let body = json!({
        "model": "local",
        "messages": messages,
        "stream": true,
        "stream_options": { "include_usage": true },
        "max_tokens": options.max_tokens.unwrap_or(2048),
        "temperature": options.temperature.unwrap_or(0.7),
        "top_p": 0.8,
        "top_k": 20,
        "min_p": 0.0,
        "presence_penalty": 1.5,
        "chat_template_kwargs": { "enable_thinking": false },
    });

    let request = reqwest::Client::new()
        .post(format!("{base_url}/v1/chat/completions"))
        .bearer_auth(api_key)
        .json(&body)
        .send();
    let response = tokio::select! {
        r = request => r,
        _ = cancel.cancelled() => return on_event(cancelled(Summary::default())),
    };
    let response = match response {
        Ok(r) if r.status().is_success() => r,
        Ok(r) => {
            let status = r.status();
            let detail = r.text().await.unwrap_or_default();
            return on_event(ChatEvent::Error {
                message: format!("The AI engine answered {status}: {detail}"),
            });
        }
        Err(e) => {
            return on_event(ChatEvent::Error {
                message: format!("Couldn't reach the AI engine: {e}"),
            })
        }
    };

    let mut parser = SseParser::default();
    let mut summary = Summary::default();
    let mut stream = response.bytes_stream();
    loop {
        let next = tokio::select! {
            n = stream.next() => n,
            // Dropping the stream closes the connection, which stops generation.
            _ = cancel.cancelled() => return on_event(cancelled(summary)),
        };
        let Some(bytes) = next else { break };
        let bytes = match bytes {
            Ok(b) => b,
            Err(e) => {
                return on_event(ChatEvent::Error {
                    message: format!("The answer was cut off: {e}"),
                })
            }
        };
        for data in parser.push(&bytes) {
            if data == "[DONE]" {
                return on_event(done(summary));
            }
            let Ok(chunk) = serde_json::from_str::<Value>(&data) else {
                continue;
            };
            if let Some(error) = chunk.get("error") {
                let message = error
                    .get("message")
                    .and_then(Value::as_str)
                    .unwrap_or("unknown error");
                return on_event(ChatEvent::Error {
                    message: message.to_string(),
                });
            }
            if let Some(text) = read_chunk(&chunk, &mut summary) {
                on_event(ChatEvent::Token { text });
            }
        }
    }
    on_event(done(summary));
}

fn done(s: Summary) -> ChatEvent {
    ChatEvent::Done {
        prompt_tokens: s.prompt_tokens,
        completion_tokens: s.completion_tokens,
        tokens_per_second: s.tokens_per_second,
        finish_reason: s.finish_reason,
    }
}

fn cancelled(mut s: Summary) -> ChatEvent {
    s.finish_reason = Some("cancelled".into());
    done(s)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sse_parser_handles_split_lines() {
        let mut p = SseParser::default();
        assert!(p.push(b"data: {\"a\"").is_empty());
        assert_eq!(p.push(b":1}\n\ndata: [DO"), vec!["{\"a\":1}"]);
        assert_eq!(p.push(b"NE]\r\n"), vec!["[DONE]"]);
        assert!(p.push(b": keep-alive comment\n").is_empty());
    }

    #[test]
    fn reads_tokens_usage_and_speed() {
        let mut s = Summary::default();
        let token: Value = serde_json::from_str(
            r#"{"choices":[{"delta":{"content":"Hi"},"finish_reason":null}]}"#,
        )
        .unwrap();
        assert_eq!(read_chunk(&token, &mut s).as_deref(), Some("Hi"));

        let last: Value = serde_json::from_str(
            r#"{"choices":[{"delta":{},"finish_reason":"stop"}],"usage":{"prompt_tokens":12,"completion_tokens":3},"timings":{"predicted_per_second":41.5}}"#,
        )
        .unwrap();
        assert_eq!(read_chunk(&last, &mut s), None);
        assert_eq!(
            s,
            Summary {
                prompt_tokens: Some(12),
                completion_tokens: Some(3),
                tokens_per_second: Some(41.5),
                finish_reason: Some("stop".into()),
            }
        );
    }

    #[test]
    fn ignores_empty_and_reasoning_deltas() {
        let mut s = Summary::default();
        let empty: Value =
            serde_json::from_str(r#"{"choices":[{"delta":{"content":""}}]}"#).unwrap();
        let think: Value =
            serde_json::from_str(r#"{"choices":[{"delta":{"reasoning_content":"hmm"}}]}"#).unwrap();
        assert_eq!(read_chunk(&empty, &mut s), None);
        assert_eq!(read_chunk(&think, &mut s), None);
    }
}
