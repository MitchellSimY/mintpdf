//! Resumable, verified downloads.
//!
//! Data goes to `<dest>.part`. If a download is interrupted or cancelled, the
//! next attempt continues from where it stopped (HTTP Range). The file only
//! gets its real name once its size and SHA-256 match the catalog, so a
//! damaged or tampered file is never used.

use futures_util::StreamExt;
use sha2::{Digest, Sha256};
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};
use tokio::fs::{self, OpenOptions};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio_util::sync::CancellationToken;

#[derive(Debug)]
pub enum DownloadError {
    Cancelled,
    Network(String),
    Disk(String),
    /// The finished file didn't match the expected size or SHA-256.
    Verification,
}

impl std::fmt::Display for DownloadError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::Cancelled => write!(f, "Download cancelled."),
            Self::Network(e) => write!(f, "Download failed: {e}. Check your connection and try again."),
            Self::Disk(e) => write!(f, "Couldn't save the download: {e}"),
            Self::Verification => write!(
                f,
                "The downloaded file didn't pass its integrity check, so it was deleted. Please try again."
            ),
        }
    }
}

pub fn part_path(dest: &Path) -> PathBuf {
    let mut name = dest.as_os_str().to_owned();
    name.push(".part");
    PathBuf::from(name)
}

/// Bytes already downloaded for `dest` (0 if nothing yet).
pub fn partial_size(dest: &Path) -> u64 {
    std::fs::metadata(part_path(dest))
        .map(|m| m.len())
        .unwrap_or(0)
}

pub struct Expected<'a> {
    pub url: &'a str,
    pub size: u64,
    pub sha256: &'a str,
}

/// Downloads `expected.url` to `dest`, resuming a previous partial download.
/// `on_progress(downloaded, total)` is called at most a few times per second.
pub async fn download_verified(
    client: &reqwest::Client,
    expected: &Expected<'_>,
    dest: &Path,
    cancel: &CancellationToken,
    mut on_progress: impl FnMut(u64, u64),
) -> Result<(), DownloadError> {
    let disk = |e: std::io::Error| DownloadError::Disk(e.to_string());
    if let Some(parent) = dest.parent() {
        fs::create_dir_all(parent).await.map_err(disk)?;
    }
    let part = part_path(dest);

    // Pick up where a previous attempt stopped, re-hashing what's already there.
    let mut hasher = Sha256::new();
    let mut have = match fs::metadata(&part).await {
        Ok(m) if m.len() <= expected.size => m.len(),
        Ok(_) => {
            fs::remove_file(&part).await.map_err(disk)?;
            0
        }
        Err(_) => 0,
    };
    // Show what's already there straight away; re-hashing a large part takes a moment.
    on_progress(have, expected.size);
    if have > 0 {
        let mut file = fs::File::open(&part).await.map_err(disk)?;
        let mut buf = vec![0u8; 1 << 20];
        loop {
            if cancel.is_cancelled() {
                return Err(DownloadError::Cancelled);
            }
            let n = file.read(&mut buf).await.map_err(disk)?;
            if n == 0 {
                break;
            }
            hasher.update(&buf[..n]);
        }
    }
    on_progress(have, expected.size);

    if have < expected.size {
        let mut request = client.get(expected.url);
        if have > 0 {
            request = request.header(reqwest::header::RANGE, format!("bytes={have}-"));
        }
        let response = tokio::select! {
            r = request.send() => r.map_err(|e| DownloadError::Network(e.to_string()))?,
            _ = cancel.cancelled() => return Err(DownloadError::Cancelled),
        };

        let status = response.status();
        let resumed = status == reqwest::StatusCode::PARTIAL_CONTENT;
        if !status.is_success() {
            return Err(DownloadError::Network(format!("server answered {status}")));
        }
        if have > 0 && !resumed {
            // The server ignored the Range request and is sending the whole file.
            have = 0;
            hasher = Sha256::new();
        }

        let mut file = OpenOptions::new()
            .create(true)
            .write(true)
            .append(resumed)
            .truncate(!resumed)
            .open(&part)
            .await
            .map_err(disk)?;

        let mut stream = response.bytes_stream();
        let mut last_report = Instant::now();
        loop {
            let chunk = tokio::select! {
                c = stream.next() => c,
                _ = cancel.cancelled() => {
                    file.flush().await.ok();
                    return Err(DownloadError::Cancelled);
                }
            };
            let Some(chunk) = chunk else { break };
            let chunk = chunk.map_err(|e| DownloadError::Network(e.to_string()))?;
            if have + chunk.len() as u64 > expected.size {
                drop(file);
                fs::remove_file(&part).await.ok();
                return Err(DownloadError::Verification);
            }
            file.write_all(&chunk).await.map_err(disk)?;
            hasher.update(&chunk);
            have += chunk.len() as u64;
            if last_report.elapsed() >= Duration::from_millis(200) {
                on_progress(have, expected.size);
                last_report = Instant::now();
            }
        }
        file.flush().await.map_err(disk)?;
        file.sync_all().await.map_err(disk)?;
    }
    on_progress(have, expected.size);

    let digest = hex::encode(hasher.finalize());
    if have != expected.size || !digest.eq_ignore_ascii_case(expected.sha256) {
        fs::remove_file(&part).await.ok();
        return Err(DownloadError::Verification);
    }
    fs::rename(&part, dest).await.map_err(disk)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::{Arc, Mutex};
    use tokio::io::{AsyncBufReadExt, BufReader};
    use tokio::net::TcpListener;

    /// A tiny HTTP server that serves `body`, honouring `Range: bytes=N-`.
    /// Records the Range header of each request.
    async fn serve(body: Vec<u8>, honour_range: bool) -> (String, Arc<Mutex<Vec<String>>>) {
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let url = format!("http://{}/file", listener.local_addr().unwrap());
        let seen = Arc::new(Mutex::new(Vec::new()));
        let seen2 = seen.clone();
        tokio::spawn(async move {
            loop {
                let (socket, _) = listener.accept().await.unwrap();
                let (read, mut write) = socket.into_split();
                let mut reader = BufReader::new(read);
                let mut range_start = 0usize;
                let mut line = String::new();
                loop {
                    line.clear();
                    reader.read_line(&mut line).await.unwrap();
                    if line == "\r\n" || line.is_empty() {
                        break;
                    }
                    if let Some(v) = line.to_ascii_lowercase().strip_prefix("range: bytes=") {
                        seen2.lock().unwrap().push(v.trim().to_string());
                        if honour_range {
                            range_start = v.trim().trim_end_matches('-').parse().unwrap();
                        }
                    }
                }
                let slice = &body[range_start..];
                let status = if range_start > 0 {
                    "206 Partial Content"
                } else {
                    "200 OK"
                };
                let head = format!(
                    "HTTP/1.1 {status}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
                    slice.len()
                );
                write.write_all(head.as_bytes()).await.unwrap();
                write.write_all(slice).await.unwrap();
                write.shutdown().await.ok();
            }
        });
        (url, seen)
    }

    fn sha(data: &[u8]) -> String {
        hex::encode(Sha256::digest(data))
    }

    fn body() -> Vec<u8> {
        (0..200_000u32).map(|i| (i % 251) as u8).collect()
    }

    #[tokio::test]
    async fn downloads_and_verifies() {
        let data = body();
        let (url, _) = serve(data.clone(), true).await;
        let dir = tempfile::tempdir().unwrap();
        let dest = dir.path().join("model.gguf");
        let hash = sha(&data);
        let expected = Expected {
            url: &url,
            size: data.len() as u64,
            sha256: &hash,
        };

        let mut last = (0, 0);
        download_verified(
            &reqwest::Client::new(),
            &expected,
            &dest,
            &CancellationToken::new(),
            |a, b| last = (a, b),
        )
        .await
        .unwrap();

        assert_eq!(std::fs::read(&dest).unwrap(), data);
        assert!(!part_path(&dest).exists());
        assert_eq!(last, (data.len() as u64, data.len() as u64));
    }

    #[tokio::test]
    async fn resumes_from_partial_file() {
        let data = body();
        let (url, seen) = serve(data.clone(), true).await;
        let dir = tempfile::tempdir().unwrap();
        let dest = dir.path().join("model.gguf");
        std::fs::write(part_path(&dest), &data[..50_000]).unwrap();
        let hash = sha(&data);
        let expected = Expected {
            url: &url,
            size: data.len() as u64,
            sha256: &hash,
        };

        download_verified(
            &reqwest::Client::new(),
            &expected,
            &dest,
            &CancellationToken::new(),
            |_, _| {},
        )
        .await
        .unwrap();

        assert_eq!(std::fs::read(&dest).unwrap(), data);
        assert_eq!(seen.lock().unwrap().as_slice(), ["50000-"]);
    }

    #[tokio::test]
    async fn restarts_when_server_ignores_range() {
        let data = body();
        let (url, _) = serve(data.clone(), false).await;
        let dir = tempfile::tempdir().unwrap();
        let dest = dir.path().join("model.gguf");
        std::fs::write(part_path(&dest), &data[..50_000]).unwrap();
        let hash = sha(&data);
        let expected = Expected {
            url: &url,
            size: data.len() as u64,
            sha256: &hash,
        };

        download_verified(
            &reqwest::Client::new(),
            &expected,
            &dest,
            &CancellationToken::new(),
            |_, _| {},
        )
        .await
        .unwrap();
        assert_eq!(std::fs::read(&dest).unwrap(), data);
    }

    #[tokio::test]
    async fn rejects_wrong_hash_and_deletes_it() {
        let data = body();
        let (url, _) = serve(data.clone(), true).await;
        let dir = tempfile::tempdir().unwrap();
        let dest = dir.path().join("model.gguf");
        let wrong = sha(b"something else");
        let expected = Expected {
            url: &url,
            size: data.len() as u64,
            sha256: &wrong,
        };

        let result = download_verified(
            &reqwest::Client::new(),
            &expected,
            &dest,
            &CancellationToken::new(),
            |_, _| {},
        )
        .await;
        assert!(matches!(result, Err(DownloadError::Verification)));
        assert!(!dest.exists());
        assert!(!part_path(&dest).exists());
    }

    #[tokio::test]
    async fn cancelling_keeps_the_partial_file() {
        let data = body();
        let (url, _) = serve(data.clone(), true).await;
        let dir = tempfile::tempdir().unwrap();
        let dest = dir.path().join("model.gguf");
        std::fs::write(part_path(&dest), &data[..10_000]).unwrap();
        let hash = sha(&data);
        let expected = Expected {
            url: &url,
            size: data.len() as u64,
            sha256: &hash,
        };
        let cancel = CancellationToken::new();
        cancel.cancel();

        let result = download_verified(
            &reqwest::Client::new(),
            &expected,
            &dest,
            &cancel,
            |_, _| {},
        )
        .await;
        assert!(matches!(result, Err(DownloadError::Cancelled)));
        assert_eq!(partial_size(&dest), 10_000);
        assert!(!dest.exists());
    }
}
