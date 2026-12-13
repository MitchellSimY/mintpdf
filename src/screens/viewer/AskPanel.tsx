import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import AiWarning, { LARGE_FILE_WARNING } from "../../components/AiWarning";
import Icon from "../../components/Icon";
import Spinner from "../../components/Spinner";
import type { PdfFile } from "../../contexts/WorkspaceContext";
import { aiStatus, formatSize } from "../../lib/ai";
import { pageRuns, parseAnswer, type Inline } from "../../lib/answer";
import { askQuestion, isLargeDocument, summarize, type AskInput, type Turn } from "../../lib/ask";
import { extractAllText, fileHash, MIN_TEXT_CHARS } from "../../lib/docText";
import { defaultOcrLanguage, downloadOcrLanguage, ocrLanguages, ocrPages, type OcrLanguage } from "../../lib/ocr";
import type { PageText } from "../../lib/rag";

interface Message {
  id: number;
  role: "user" | "assistant";
  text: string;
  /** Progress note shown while an answer is being prepared. */
  status?: string;
  streaming?: boolean;
  error?: string;
  /** The answer was based on selected passages only. */
  partial?: boolean;
  stopped?: boolean;
}

interface ModelInfo {
  name: string;
  context: number;
}

// Kept for the session: extracted text by file content, conversations by open file.
const textCache = new Map<string, PageText[]>();
const conversations = new Map<string, Message[]>();
// Pages OCR has already been run on (by file content), so blank pages don't ask again.
const ocrDone = new Map<string, Set<number>>();
let nextId = 1;

const SUGGESTIONS = [
  { label: "Summarize this document", kind: "summary" as const },
  { label: "What are the key dates, deadlines and amounts?", kind: "ask" as const },
  { label: "Explain this document in plain language", kind: "ask" as const },
];

export default function AskPanel({
  file,
  onGoToPage,
  onClose,
}: {
  file: PdfFile;
  onGoToPage: (page: number) => void;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const [model, setModel] = useState<ModelInfo | null | undefined>(undefined); // undefined = checking
  const [pages, setPages] = useState<PageText[] | null>(null);
  const [indexing, setIndexing] = useState<{ done: number; total: number } | null>(null);
  const [messages, setMessages] = useState<Message[]>(() => conversations.get(file.id) ?? []);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const hashRef = useRef<string | null>(null);

  useEffect(() => {
    conversations.set(file.id, messages);
  }, [file.id, messages]);

  // Which model is ready, if any.
  useEffect(() => {
    void aiStatus()
      .then((s) => {
        const active = s.models.find((m) => m.id === s.activeModel && m.installed);
        setModel(active && s.runtime.installed ? { name: active.name, context: active.context } : null);
      })
      .catch(() => setModel(null));
  }, []);

  // Read the document's text once per file (cached by content for the session).
  useEffect(() => {
    let cancelled = false;
    const abort = new AbortController();
    void (async () => {
      const hash = await fileHash(file.bytes);
      hashRef.current = hash;
      const cached = textCache.get(hash);
      if (cached) {
        setPages(cached);
        return;
      }
      setIndexing({ done: 0, total: file.pageCount });
      const text = await extractAllText(
        file.doc,
        (done, total) => !cancelled && setIndexing({ done, total }),
        abort.signal,
      );
      textCache.set(hash, text);
      if (!cancelled) {
        setPages(text);
        setIndexing(null);
      }
    })().catch(() => !cancelled && setIndexing(null));
    return () => {
      cancelled = true;
      abort.abort();
    };
  }, [file]);

  useEffect(() => () => abortRef.current?.abort(), []);

  // Keep the newest message in view while answers stream in.
  useEffect(() => {
    const el = listRef.current;
    if (el && el.scrollHeight - el.scrollTop - el.clientHeight < 160) el.scrollTop = el.scrollHeight;
  }, [messages]);

  const updateMessage = (id: number, patch: Partial<Message> | ((m: Message) => Partial<Message>)) =>
    setMessages((list) =>
      list.map((m) => (m.id === id ? { ...m, ...(typeof patch === "function" ? patch(m) : patch) } : m)),
    );

  const send = useCallback(
    async (question: string, kind: "ask" | "summary") => {
      if (!pages || !model || busy || !question.trim()) return;
      const history: Turn[] = messages
        .filter((m) => !m.error && m.text && !m.streaming)
        .map((m) => ({ role: m.role, content: m.text }));
      // IDs are taken here, not inside the state updater: React may run updaters twice.
      const questionId = nextId++;
      const answerId = nextId++;
      setMessages((list) => [
        ...list,
        { id: questionId, role: "user", text: question },
        { id: answerId, role: "assistant", text: "", streaming: true, status: "Reading the document…" },
      ]);
      setInput("");
      setBusy(true);
      const abort = new AbortController();
      abortRef.current = abort;

      // Tokens arrive quickly; apply them in batches to keep rendering smooth.
      let pending = "";
      let frame = 0;
      const flush = () => {
        frame = 0;
        const text = pending;
        pending = "";
        updateMessage(answerId, (m) => ({ text: m.text + text, status: undefined }));
      };

      const request: AskInput = {
        fileName: file.name,
        pageCount: file.pageCount,
        pages,
        contextTokens: model.context,
        history,
        signal: abort.signal,
        onToken: (t) => {
          pending += t;
          if (!frame) frame = requestAnimationFrame(flush);
        },
        onStatus: (status) => updateMessage(answerId, { status }),
      };
      const result = kind === "summary" ? await summarize(request) : await askQuestion(question, request);
      if (frame) cancelAnimationFrame(frame);
      if (pending) flush();

      updateMessage(answerId, (m) => ({
        streaming: false,
        status: undefined,
        partial: result.partial,
        stopped: result.finish === "cancelled",
        error:
          result.finish === "error"
            ? result.error
            : !m.text && result.finish !== "cancelled"
              ? "The model didn't return an answer. Try asking again."
              : undefined,
      }));
      setBusy(false);
      abortRef.current = null;
    },
    [pages, model, busy, messages, file],
  );

  const attempted = (hashRef.current && ocrDone.get(hashRef.current)) || new Set<number>();
  const pagesNeedingOcr =
    pages?.filter((p) => p.text.trim().length < MIN_TEXT_CHARS && !attempted.has(p.page)).map((p) => p.page) ?? [];
  const noText = !!pages && pages.every((p) => p.text.trim().length < MIN_TEXT_CHARS);
  // Recomputed as OCR adds text, so the warning appears once the document outgrows the model.
  const largeFile = useMemo(() => !!pages && !!model && isLargeDocument(pages, model.context), [pages, model]);

  return (
    <aside className="flex w-[400px] shrink-0 flex-col border-l border-(--color-border) bg-(--color-background-secondary)">
      <header className="flex items-center justify-between gap-2 border-b border-(--color-border) px-4 py-2.5">
        <h2 className="text-body flex items-center gap-2 font-semibold">
          <Icon name="sparkle" size={15} className="text-(--color-accent)" />
          Ask this PDF
        </h2>
        <div className="flex items-center gap-1">
          {messages.length > 0 && !busy && (
            <button className="btn-ghost rounded-md px-2 py-1 text-xs" onClick={() => setMessages([])}>
              Clear chat
            </button>
          )}
          <button aria-label="Close panel" className="btn-ghost rounded-md p-1.5" onClick={onClose}>
            <Icon name="close" size={13} />
          </button>
        </div>
      </header>

      {model === undefined ? (
        <Centered>
          <Spinner size={20} />
        </Centered>
      ) : model === null ? (
        <Centered>
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-(--color-accent-soft) text-(--color-accent)">
            <Icon name="sparkle" size={20} />
          </span>
          <p className="text-heading">Set up on-device AI</p>
          <p className="text-caption text-(--color-text-secondary)">
            Download a model once to summarize this PDF and ask questions about it. Everything runs on this computer.
          </p>
          <AiWarning className="justify-center" />
          <button className="btn-primary mt-1 rounded-md px-4 py-2 text-sm" onClick={() => navigate("/settings/ai")}>
            Choose a model
          </button>
        </Centered>
      ) : (
        <>
          <div ref={listRef} className="scroll-container flex flex-1 flex-col gap-4 overflow-y-auto px-4 py-4">
            {indexing && (
              <div className="text-caption flex items-center gap-2 text-(--color-text-secondary)">
                <Spinner size={14} /> Reading page {indexing.done} of {indexing.total}…
              </div>
            )}

            {pages && pagesNeedingOcr.length > 0 && (
              <OcrBanner
                file={file}
                missing={pagesNeedingOcr}
                allMissing={noText}
                onDone={(updated) => {
                  const merged = pages.map((p) => (updated.has(p.page) ? { ...p, text: updated.get(p.page)! } : p));
                  if (hashRef.current) {
                    textCache.set(hashRef.current, merged);
                    const done = ocrDone.get(hashRef.current) ?? new Set<number>();
                    updated.forEach((_, page) => done.add(page));
                    ocrDone.set(hashRef.current, done);
                  }
                  setPages(merged);
                }}
              />
            )}

            {largeFile && !noText && <AiWarning variant="banner" text={LARGE_FILE_WARNING} />}

            {pages && !noText && messages.length === 0 && (
              <div className="flex flex-col gap-2">
                <p className="text-caption text-(--color-text-secondary)">
                  Ask anything about <span className="font-medium text-(--color-text-primary)">{file.name}</span>.
                  Answers cite the pages they come from.
                </p>
                <AiWarning variant="banner" />
                {SUGGESTIONS.map((s) => (
                  <button
                    key={s.label}
                    onClick={() => void send(s.label, s.kind)}
                    className="surface-interactive text-caption rounded-(--radius-md) px-3 py-2 text-left"
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            )}

            {messages.map((m) =>
              m.role === "user" ? (
                <div
                  key={m.id}
                  className="text-caption selectable ml-8 self-end rounded-(--radius-lg) rounded-br-sm bg-(--color-accent) px-3 py-2 text-(--color-accent-foreground)"
                >
                  {m.text}
                </div>
              ) : (
                <AnswerView key={m.id} message={m} pageCount={file.pageCount} onGoToPage={onGoToPage} />
              ),
            )}
          </div>

          <form
            className="border-t border-(--color-border) p-3"
            onSubmit={(e) => {
              e.preventDefault();
              void send(input, "ask");
            }}
          >
            <div className="flex items-end gap-2 rounded-(--radius-lg) border border-(--color-border) bg-(--color-surface) p-1.5 focus-within:border-(--color-accent)">
              <textarea
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    void send(input, "ask");
                  }
                }}
                rows={Math.min(5, Math.max(1, input.split("\n").length))}
                placeholder={noText ? "Read the scanned pages first" : "Ask a question…"}
                disabled={!pages || noText}
                aria-label="Your question"
                className="max-h-32 min-h-8 flex-1 resize-none bg-transparent px-2 py-1.5 text-sm text-(--color-text-primary) outline-none placeholder:text-(--color-text-tertiary)"
              />
              {busy ? (
                <button
                  type="button"
                  className="btn-secondary rounded-md px-3 py-1.5 text-sm"
                  onClick={() => abortRef.current?.abort()}
                >
                  Stop
                </button>
              ) : (
                <button
                  type="submit"
                  className="btn-primary rounded-md px-3 py-1.5 text-sm"
                  disabled={!input.trim() || !pages || noText}
                >
                  Ask
                </button>
              )}
            </div>
            <p className="text-footnote mt-2 text-(--color-text-tertiary)">
              {model.name} runs on this computer. Check answers against the cited pages.
            </p>
            <AiWarning className="mt-1" />
          </form>
        </>
      )}
    </aside>
  );
}

function Centered({ children }: { children: ReactNode }) {
  return <div className="flex flex-1 flex-col items-center justify-center gap-2 p-8 text-center">{children}</div>;
}

function InlineView({ parts, onGoToPage }: { parts: Inline[]; onGoToPage: (page: number) => void }) {
  return (
    <>
      {parts.map((p, i) => {
        switch (p.type) {
          case "bold":
            return <strong key={i}>{p.value}</strong>;
          case "italic":
            return <em key={i}>{p.value}</em>;
          case "code":
            return (
              <code key={i} className="rounded bg-(--color-background-tertiary) px-1 font-mono text-[0.92em]">
                {p.value}
              </code>
            );
          case "cite":
            return (
              <span key={i} className="whitespace-nowrap">
                {pageRuns(p.pages).map(({ from, to }) => (
                  <button
                    key={from}
                    onClick={() => onGoToPage(from)}
                    title={`Go to page ${from}`}
                    className="ml-1 inline-flex items-center rounded-full bg-(--color-accent-soft) px-1.5 align-baseline text-[11px] font-semibold text-(--color-text-accent) hover:bg-(--color-accent) hover:text-(--color-accent-foreground)"
                  >
                    {from === to ? `p. ${from}` : `pp. ${from}–${to}`}
                  </button>
                ))}
              </span>
            );
          default:
            return <Fragment key={i}>{p.value}</Fragment>;
        }
      })}
    </>
  );
}

function AnswerView({
  message,
  pageCount,
  onGoToPage,
}: {
  message: Message;
  pageCount: number;
  onGoToPage: (page: number) => void;
}) {
  const blocks = parseAnswer(message.text, pageCount);
  return (
    <div className="text-caption selectable flex flex-col gap-2 leading-relaxed">
      {message.status && !message.text && (
        <span className="flex items-center gap-2 text-(--color-text-secondary)">
          <Spinner size={13} /> {message.status}
        </span>
      )}
      {blocks.map((b, i) =>
        b.type === "heading" ? (
          <p key={i} className="font-semibold">
            <InlineView parts={b.inline} onGoToPage={onGoToPage} />
          </p>
        ) : b.type === "paragraph" ? (
          <p key={i}>
            <InlineView parts={b.inline} onGoToPage={onGoToPage} />
          </p>
        ) : (
          <ul key={i} className={`flex flex-col gap-1 pl-5 ${b.ordered ? "list-decimal" : "list-disc"}`}>
            {b.items.map((item, j) => (
              <li key={j}>
                <InlineView parts={item} onGoToPage={onGoToPage} />
              </li>
            ))}
          </ul>
        ),
      )}
      {message.streaming && message.text && (
        <span className="inline-block h-3 w-1.5 animate-pulse bg-(--color-accent)" />
      )}
      {message.stopped && <p className="text-footnote text-(--color-text-tertiary)">Stopped.</p>}
      {!message.streaming && !message.error && message.text && <AiWarning className="mt-1" />}
      {message.partial && !message.streaming && !message.error && (
        <p className="text-footnote text-(--color-text-tertiary)">
          This document is long, so the answer is based on the passages that best match your question.
        </p>
      )}
      {message.error && (
        <p role="alert" className="text-(--color-error)">
          {message.error}
        </p>
      )}
    </div>
  );
}

function OcrBanner({
  file,
  missing,
  allMissing,
  onDone,
}: {
  file: PdfFile;
  missing: number[];
  allMissing: boolean;
  onDone: (text: Map<number, string>) => void;
}) {
  const [languages, setLanguages] = useState<OcrLanguage[]>([]);
  const [language, setLanguage] = useState(defaultOcrLanguage);
  const [state, setState] = useState<
    { step: "idle" } | { step: "download" } | { step: "read"; done: number; total: number }
  >({
    step: "idle",
  });
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    void ocrLanguages()
      .then(setLanguages)
      .catch(() => {});
    return () => abortRef.current?.abort();
  }, []);

  const chosen = languages.find((l) => l.code === language);

  const run = async () => {
    setError(null);
    const abort = new AbortController();
    abortRef.current = abort;
    try {
      if (chosen && !chosen.installed) {
        setState({ step: "download" });
        await downloadOcrLanguage(language);
      }
      setState({ step: "read", done: 0, total: missing.length });
      const text = await ocrPages(
        file.doc,
        missing.map((p) => p - 1),
        language,
        (done, total) => setState({ step: "read", done, total }),
        abort.signal,
      );
      // ocrPages returns 0-based indices; the rest of the panel uses page numbers.
      onDone(new Map([...text].map(([index, t]) => [index + 1, t])));
    } catch (e) {
      if (!abort.signal.aborted) setError(String(e));
    } finally {
      setState({ step: "idle" });
      abortRef.current = null;
    }
  };

  const pagesLabel = missing.length === 1 ? `Page ${missing[0]} is` : `${missing.length} pages are`;

  return (
    <div className="surface-elevated text-caption flex flex-col gap-2 rounded-(--radius-md) p-3">
      <p>
        {allMissing
          ? "This PDF is a scan, so its text can't be read directly."
          : `${pagesLabel} scanned images, so their text can't be read directly.`}{" "}
        MintPDF can read {allMissing ? "it" : "them"} with text recognition (OCR) on this computer.
      </p>
      {state.step === "idle" ? (
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
            aria-label="Language of the scanned text"
            className="rounded-md border border-(--color-border) bg-(--color-surface) px-2 py-1 text-sm text-(--color-text-primary)"
          >
            {(languages.length ? languages : [{ code: language, name: language, size: 0, installed: true }]).map(
              (l) => (
                <option key={l.code} value={l.code}>
                  {l.name}
                  {!l.installed && l.size ? ` (${formatSize(l.size)} download)` : ""}
                </option>
              ),
            )}
          </select>
          <button className="btn-primary rounded-md px-3 py-1 text-sm" onClick={run}>
            Read with OCR
          </button>
        </div>
      ) : (
        <div className="flex items-center gap-2 text-(--color-text-secondary)">
          <Spinner size={13} />
          {state.step === "download"
            ? `Downloading ${chosen?.name ?? ""} text recognition…`
            : `Reading scanned page ${Math.min(state.done + 1, state.total)} of ${state.total}…`}
          <button className="btn-ghost ml-auto rounded px-2 py-0.5 text-xs" onClick={() => abortRef.current?.abort()}>
            Stop
          </button>
        </div>
      )}
      {error && (
        <p role="alert" className="text-(--color-error)">
          OCR didn't work: {error}
        </p>
      )}
    </div>
  );
}
