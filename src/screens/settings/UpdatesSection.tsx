import { useState } from "react";
import type { Update } from "@tauri-apps/plugin-updater";
import Spinner from "../../components/Spinner";
import { autoCheckEnabled, checkForUpdate, foundUpdate, installAndRestart, setAutoCheck } from "../../lib/updates";

type State =
  | { step: "idle"; message?: string }
  | { step: "checking" }
  | { step: "available"; update: Update }
  | { step: "installing"; update: Update; progress: number | null }
  | { step: "error"; message: string };

/** Settings rows for app updates. */
export default function UpdatesSection({ version }: { version: string }) {
  const [auto, setAuto] = useState(autoCheckEnabled);
  const [state, setState] = useState<State>(() => {
    const update = foundUpdate();
    return update ? { step: "available", update } : { step: "idle" };
  });

  const check = async () => {
    setState({ step: "checking" });
    try {
      const update = await checkForUpdate();
      setState(update ? { step: "available", update } : { step: "idle", message: "MintPDF is up to date." });
    } catch (e) {
      console.warn("Update check failed:", e);
      setState({
        step: "error",
        message: "Couldn't reach MintPDF's releases on GitHub. Check your internet connection and try again later.",
      });
    }
  };

  const install = async (update: Update) => {
    setState({ step: "installing", update, progress: null });
    try {
      await installAndRestart(update, (progress) => setState({ step: "installing", update, progress }));
    } catch (e) {
      setState({ step: "error", message: `The update couldn't be installed: ${String(e)}` });
    }
  };

  return (
    <>
      <div className="flex items-center justify-between gap-6 px-5 py-4">
        <div className="min-w-0">
          <p className="text-body">{version ? `MintPDF ${version}` : "MintPDF"}</p>
          <p className="text-caption mt-0.5 text-(--color-text-secondary)" role="status">
            {state.step === "checking" && "Checking for updates…"}
            {state.step === "idle" && (state.message ?? "Updates come from MintPDF's GitHub releases.")}
            {state.step === "available" && `Version ${state.update.version} is available.`}
            {state.step === "installing" &&
              (state.progress === null
                ? `Downloading ${state.update.version}…`
                : `Downloading ${state.update.version}… ${Math.round(state.progress * 100)}%`)}
            {state.step === "error" && <span className="text-(--color-error)">{state.message}</span>}
          </p>
        </div>
        {state.step === "available" ? (
          <button
            className="btn-primary shrink-0 rounded-md px-3 py-1.5 text-sm whitespace-nowrap"
            onClick={() => void install(state.update)}
          >
            Install and restart
          </button>
        ) : (
          <button
            className="btn-secondary flex shrink-0 items-center gap-1.5 rounded-md px-3 py-1.5 text-sm whitespace-nowrap"
            disabled={state.step === "checking" || state.step === "installing"}
            onClick={() => void check()}
          >
            {(state.step === "checking" || state.step === "installing") && <Spinner size={12} />}
            Check for updates
          </button>
        )}
      </div>

      {state.step === "available" && state.update.body && (
        <div className="px-5 py-3">
          <p className="text-caption mb-1 font-medium">What's new</p>
          <p className="text-caption selectable max-h-40 overflow-y-auto whitespace-pre-wrap text-(--color-text-secondary)">
            {state.update.body}
          </p>
        </div>
      )}

      <label className="flex cursor-pointer items-center justify-between gap-6 px-5 py-4">
        <span>
          <span className="text-body block">Check automatically</span>
          <span className="text-caption mt-0.5 block text-(--color-text-secondary)">
            Once a day, MintPDF asks GitHub whether a newer version exists. Nothing about you or your files is sent.
          </span>
        </span>
        <input
          type="checkbox"
          role="switch"
          checked={auto}
          onChange={(e) => {
            setAuto(e.target.checked);
            setAutoCheck(e.target.checked);
          }}
          className="h-4 w-4 shrink-0 accent-(--color-accent)"
        />
      </label>
    </>
  );
}
