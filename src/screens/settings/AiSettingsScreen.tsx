import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { ask } from "@tauri-apps/plugin-dialog";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import AppLayout from "../../components/AppLayout";
import AiWarning from "../../components/AiWarning";
import Icon from "../../components/Icon";
import Spinner, { CenteredState } from "../../components/Spinner";
import { useToast } from "../../contexts/ToastContext";
import {
  aiStatus,
  cancelDownload,
  chat,
  deleteModel,
  downloadModel,
  formatSize,
  removeAllAi,
  setActiveModel,
  startEngine,
  stopEngine,
  type AiStatus,
  type DownloadProgress,
  type ModelStatus,
} from "../../lib/ai";

const GB = 1024 ** 3;

function Card({ title, children, actions }: { title: string; children: ReactNode; actions?: ReactNode }) {
  return (
    <section className="surface-elevated rounded-(--radius-lg)">
      <header className="flex items-center justify-between gap-4 border-b border-(--color-border) px-5 py-3">
        <h2 className="text-caption font-semibold tracking-wide text-(--color-text-secondary) uppercase">{title}</h2>
        {actions}
      </header>
      <div className="px-5 py-4">{children}</div>
    </section>
  );
}

function Fact({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div>
      <dt className="text-footnote text-(--color-text-secondary)">{label}</dt>
      <dd className="text-caption mt-0.5 font-medium">{value}</dd>
    </div>
  );
}

interface ActiveDownload {
  modelId: string;
  progress: DownloadProgress | null;
  /** Bytes per second, smoothed. */
  speed: number;
}

export default function AiSettingsScreen() {
  const navigate = useNavigate();
  const toast = useToast();
  const [status, setStatus] = useState<AiStatus | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [download, setDownload] = useState<ActiveDownload | null>(null);
  const [engineBusy, setEngineBusy] = useState(false);

  const refresh = useCallback(async () => {
    try {
      setStatus(await aiStatus());
      setLoadError(null);
    } catch (e) {
      setLoadError(String(e));
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const startDownload = async (model: ModelStatus) => {
    let last = { at: performance.now(), bytes: 0, phase: "" };
    setDownload({ modelId: model.id, progress: null, speed: 0 });
    try {
      let speed = 0;
      await downloadModel(model.id, (p) => {
        // Computed here, not inside the state updater: React may run updaters later,
        // after `last` has already moved on.
        const now = performance.now();
        if (p.phase === last.phase && now > last.at && p.downloaded >= last.bytes) {
          const instant = ((p.downloaded - last.bytes) * 1000) / (now - last.at);
          speed = speed ? speed * 0.8 + instant * 0.2 : instant;
        } else {
          speed = 0;
        }
        last = { at: now, bytes: p.downloaded, phase: p.phase };
        const current = speed;
        setDownload((d) => (d ? { ...d, progress: p, speed: current } : d));
      });
      toast.show("success", `${model.name} is ready to use.`);
    } catch (e) {
      const message = String(e);
      if (message.includes("cancelled")) toast.show("info", "Download paused. You can resume it later.");
      else toast.show("error", message);
    } finally {
      setDownload(null);
      void refresh();
    }
  };

  const remove = async (model: ModelStatus) => {
    const ok = await ask(
      `Delete ${model.name}? This frees ${formatSize(model.size)}. You can download it again later.`,
      {
        title: "Delete model?",
        kind: "warning",
      },
    );
    if (!ok) return;
    try {
      await deleteModel(model.id);
    } catch (e) {
      toast.show("error", String(e));
    }
    void refresh();
  };

  const use = async (model: ModelStatus) => {
    try {
      await setActiveModel(model.id);
    } catch (e) {
      toast.show("error", String(e));
    }
    void refresh();
  };

  const toggleEngine = async () => {
    setEngineBusy(true);
    try {
      if (status?.engine.running) await stopEngine();
      else await startEngine();
    } catch (e) {
      toast.show("error", String(e));
    } finally {
      setEngineBusy(false);
      void refresh();
    }
  };

  const removeEverything = async () => {
    const ok = await ask(
      "This deletes the AI engine and every downloaded model. PDF tools keep working. You can set up AI again at any time.",
      { title: "Remove all AI files?", kind: "warning" },
    );
    if (!ok) return;
    try {
      await removeAllAi();
      toast.show("success", "All AI files were removed.");
    } catch (e) {
      toast.show("error", String(e));
    }
    void refresh();
  };

  if (loadError) {
    return (
      <AppLayout title="On-device AI" onBack={() => navigate(-1)} hideSettings>
        <CenteredState title="Couldn't load AI settings" detail={loadError} />
      </AppLayout>
    );
  }
  if (!status) {
    return (
      <AppLayout title="On-device AI" onBack={() => navigate(-1)} hideSettings>
        <CenteredState title="Checking this computer…">
          <Spinner size={24} />
        </CenteredState>
      </AppLayout>
    );
  }

  const { hardware, runtime, engine } = status;
  const anyInstalled = status.models.some((m) => m.installed);
  const activeName = status.models.find((m) => m.id === status.activeModel)?.name;
  const gpu = status.devices.map((d) => d.name).join(", ");

  return (
    <AppLayout title="On-device AI" onBack={() => navigate(-1)} hideSettings>
      <div className="scroll-container flex-1 overflow-y-auto">
        <div className="mx-auto flex max-w-3xl flex-col gap-6 px-8 py-10 animate-fade-in">
          <section className="flex gap-4">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-(--radius-lg) bg-(--color-accent-soft) text-(--color-accent)">
              <Icon name="sparkle" size={22} />
            </span>
            <div>
              <h1 className="text-title">AI that stays on your computer</h1>
              <p className="text-body mt-1 text-(--color-text-secondary)">
                Download a model once and MintPDF can summarize PDFs and answer questions about them, even offline. Your
                documents are never uploaded. This is optional: every PDF tool works without it.
              </p>
            </div>
          </section>

          <AiWarning variant="banner" />

          {!runtime.available && (
            <p role="alert" className="text-caption rounded-(--radius-md) bg-(--color-background-tertiary) px-4 py-3">
              On-device AI isn't available for this kind of computer yet.
            </p>
          )}

          <Card title="This computer">
            <dl className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-4">
              <Fact label="Memory" value={`${(hardware.totalRam / GB).toFixed(0)} GB`} />
              <Fact label="Processor" value={<span title={hardware.cpu}>{hardware.cpuCores} cores</span>} />
              <Fact
                label="Graphics"
                value={gpu || (runtime.installed ? "None found (uses the processor)" : "Checked after setup")}
              />
              <Fact label="Free disk space" value={formatSize(hardware.freeDisk)} />
            </dl>
          </Card>

          <Card title="Models">
            <div className="flex flex-col gap-3">
              {status.models.map((model) => (
                <ModelRow
                  key={model.id}
                  model={model}
                  status={status}
                  download={download?.modelId === model.id ? download : null}
                  otherDownloading={!!download && download.modelId !== model.id}
                  onDownload={() => startDownload(model)}
                  onCancel={() => void cancelDownload()}
                  onDelete={() => remove(model)}
                  onUse={() => use(model)}
                />
              ))}
              <p className="text-footnote text-(--color-text-tertiary)">
                Models are Qwen 3.5 (Apache-2.0), run by llama.cpp {runtime.version}. The first download also installs
                the AI engine ({formatSize(runtime.downloadSize)}). Downloads are checked for integrity before use.
              </p>
            </div>
          </Card>

          {anyInstalled && (
            <Card
              title="AI engine"
              actions={
                <button
                  className="btn-secondary flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm"
                  disabled={engineBusy || !status.activeModel}
                  onClick={toggleEngine}
                >
                  {engineBusy && <Spinner size={12} />}
                  {engine.running ? "Stop" : "Start"}
                </button>
              }
            >
              <p className="text-caption">
                {engine.running ? (
                  <>
                    <span className="mr-2 inline-block h-2 w-2 rounded-full bg-(--color-success)" />
                    Running {activeName}
                    <span className="text-(--color-text-secondary)">
                      {status.devices[0] ? ` on ${status.devices[0].name}` : " on the processor"}
                    </span>
                  </>
                ) : (
                  <span className="text-(--color-text-secondary)">
                    Not running. It starts by itself when you ask a question and stops after 10 minutes unused.
                  </span>
                )}
              </p>
              {status.activeModel && <TryIt onRan={refresh} />}
            </Card>
          )}

          <Card title="Storage">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-caption min-w-0">
                {status.storageUsed > 0 ? (
                  <>
                    AI files use <strong>{formatSize(status.storageUsed)}</strong>
                  </>
                ) : (
                  "Nothing downloaded yet. AI files will be stored in:"
                )}
                <span className="selectable block truncate text-(--color-text-secondary)" title={status.storageDir}>
                  {status.storageDir}
                </span>
              </p>
              <div className="flex gap-2">
                {status.storageUsed > 0 && (
                  <>
                    <button
                      className="btn-secondary rounded-md px-3 py-1.5 text-sm"
                      onClick={() => void revealItemInDir(status.storageDir)}
                    >
                      Show in folder
                    </button>
                    <button
                      className="btn-secondary rounded-md px-3 py-1.5 text-sm hover:text-(--color-error)"
                      disabled={!!download}
                      onClick={removeEverything}
                    >
                      Remove all AI files
                    </button>
                  </>
                )}
              </div>
            </div>
          </Card>
        </div>
      </div>
    </AppLayout>
  );
}

function ModelRow({
  model,
  status,
  download,
  otherDownloading,
  onDownload,
  onCancel,
  onDelete,
  onUse,
}: {
  model: ModelStatus;
  status: AiStatus;
  download: ActiveDownload | null;
  otherDownloading: boolean;
  onDownload: () => void;
  onCancel: () => void;
  onDelete: () => void;
  onUse: () => void;
}) {
  const ramGb = status.hardware.totalRam / GB + 0.5;
  const tooBig = ramGb < model.minRamGb;
  const recommended = status.recommendedModel === model.id;
  const active = status.activeModel === model.id;

  return (
    <div
      className={`rounded-(--radius-md) border px-4 py-3 ${
        active ? "border-(--color-accent) bg-(--color-accent-soft)" : "border-(--color-border)"
      }`}
    >
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-body font-semibold">{model.name}</h3>
            <span className="text-footnote rounded-full bg-(--color-background-tertiary) px-2 py-0.5 text-(--color-text-secondary)">
              {model.tier}
            </span>
            {recommended && (
              <span className="text-footnote rounded-full bg-(--color-accent) px-2 py-0.5 font-medium text-(--color-accent-foreground)">
                Recommended for this computer
              </span>
            )}
          </div>
          <p className="text-caption mt-1 text-(--color-text-secondary)">{model.description}</p>
          <p className="text-footnote mt-1 text-(--color-text-tertiary)">
            {formatSize(model.size)} · works best with {model.recommendedRamGb} GB memory · {model.license}
          </p>
          {tooBig && !model.installed && (
            <p className="text-footnote mt-1 text-(--color-warning)">
              This computer has less memory than this model needs, so it may be very slow.
            </p>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {model.installed ? (
            <>
              {active ? (
                <span className="text-caption flex items-center gap-1 font-medium text-(--color-text-accent)">
                  <Icon name="check" size={14} /> In use
                </span>
              ) : (
                <button className="btn-secondary rounded-md px-3 py-1.5 text-sm" onClick={onUse}>
                  Use
                </button>
              )}
              <button
                aria-label={`Delete ${model.name}`}
                title="Delete"
                className="btn-ghost rounded-md p-1.5"
                onClick={onDelete}
              >
                <Icon name="trash" size={14} />
              </button>
            </>
          ) : download ? (
            <button className="btn-secondary rounded-md px-3 py-1.5 text-sm" onClick={onCancel}>
              Pause
            </button>
          ) : (
            <button
              className="btn-primary flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm"
              disabled={otherDownloading || !status.runtime.available}
              onClick={onDownload}
            >
              <Icon name="save" size={14} />
              {model.partialBytes > 0 ? "Resume" : "Download"}
            </button>
          )}
        </div>
      </div>

      {download && <DownloadBar download={download} />}
      {!download && !model.installed && model.partialBytes > 0 && (
        <p className="text-footnote mt-2 text-(--color-text-secondary)">
          {formatSize(model.partialBytes)} of {formatSize(model.size)} downloaded so far.
        </p>
      )}
    </div>
  );
}

function DownloadBar({ download }: { download: ActiveDownload }) {
  const p = download.progress;
  const fraction = p && p.total > 0 ? p.downloaded / p.total : 0;
  const remaining = p && download.speed > 0 ? (p.total - p.downloaded) / download.speed : null;
  const label = !p
    ? "Starting…"
    : `${p.phase === "engine" ? "Installing the AI engine" : "Downloading the model"} · ${formatSize(p.downloaded)} of ${formatSize(p.total)}`;
  const timeLeft =
    remaining === null
      ? ""
      : remaining > 90
        ? ` · about ${Math.ceil(remaining / 60)} min left`
        : ` · ${Math.ceil(remaining)} s left`;

  return (
    <div className="mt-3">
      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(fraction * 100)}
        aria-label={label}
        className="h-2 overflow-hidden rounded-full bg-(--color-background-tertiary)"
      >
        <div
          className="h-full rounded-full bg-(--color-accent) transition-[width] duration-300"
          style={{ width: `${fraction * 100}%` }}
        />
      </div>
      <p className="text-footnote mt-1.5 text-(--color-text-secondary) tabular-nums">
        {label}
        {download.speed > 0 && ` · ${formatSize(download.speed)}/s`}
        {timeLeft}
      </p>
    </div>
  );
}

/** A quick prompt to check the model works and see how fast it is. */
function TryIt({ onRan }: { onRan: () => void }) {
  const [prompt, setPrompt] = useState("In two sentences, what can you help me with when reading a PDF?");
  const [answer, setAnswer] = useState("");
  const [stats, setStats] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const cancelRef = useRef<(() => void) | null>(null);
  const started = useRef(0);

  useEffect(() => () => cancelRef.current?.(), []);

  const run = async () => {
    setAnswer("");
    setStats(null);
    setError(null);
    setRunning(true);
    started.current = performance.now();
    const { cancel, finished } = chat([{ role: "user", content: prompt }], (event) => {
      if (event.type === "token") setAnswer((a) => a + event.text);
      else if (event.type === "error") setError(event.message);
      else {
        const parts = [`${((performance.now() - started.current) / 1000).toFixed(1)} s`];
        if (event.tokensPerSecond) parts.push(`${event.tokensPerSecond.toFixed(0)} tokens/s`);
        if (event.finishReason === "cancelled") parts.push("stopped");
        setStats(parts.join(" · "));
      }
    });
    cancelRef.current = cancel;
    await finished;
    cancelRef.current = null;
    setRunning(false);
    onRan();
  };

  return (
    <div className="mt-4 flex flex-col gap-2 border-t border-(--color-border) pt-4">
      <label htmlFor="try-prompt" className="text-caption font-medium">
        Try it
      </label>
      <div className="flex gap-2">
        <input
          id="try-prompt"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && !running && prompt.trim() && void run()}
          className="min-w-0 flex-1 rounded-md border border-(--color-border) bg-(--color-surface) px-3 py-1.5 text-sm text-(--color-text-primary) focus:border-(--color-accent) focus:outline-none"
        />
        {running ? (
          <button className="btn-secondary rounded-md px-3 py-1.5 text-sm" onClick={() => cancelRef.current?.()}>
            Stop
          </button>
        ) : (
          <button className="btn-primary rounded-md px-3 py-1.5 text-sm" disabled={!prompt.trim()} onClick={run}>
            Ask
          </button>
        )}
      </div>
      {(answer || running) && (
        <div className="text-caption selectable min-h-12 rounded-md bg-(--color-background-secondary) px-3 py-2 whitespace-pre-wrap">
          {answer || <Spinner size={14} label="Loading the model…" />}
        </div>
      )}
      {error && (
        <p role="alert" className="text-caption text-(--color-error)">
          {error}
        </p>
      )}
      {stats && <p className="text-footnote text-(--color-text-tertiary)">{stats}</p>}
      {answer && !running && <AiWarning />}
    </div>
  );
}
