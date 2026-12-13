/**
 * App updates from GitHub Releases (Tauri updater). Updates are verified with
 * MintPDF's update signing key before they're installed.
 */
import { relaunch } from "@tauri-apps/plugin-process";
import { check, type Update } from "@tauri-apps/plugin-updater";

const AUTO_KEY = "mintpdf.updates.auto";
const LAST_KEY = "mintpdf.updates.lastCheck";
const DAY = 24 * 60 * 60 * 1000;

/** The newest update found this session, so Settings can show it without checking again. */
let found: Update | null = null;
export const foundUpdate = () => found;

export const autoCheckEnabled = () => localStorage.getItem(AUTO_KEY) !== "false";
export const setAutoCheck = (on: boolean) => localStorage.setItem(AUTO_KEY, String(on));

export function dueForAutoCheck(now = Date.now()): boolean {
  return autoCheckEnabled() && now - Number(localStorage.getItem(LAST_KEY) ?? 0) > DAY;
}

/** Asks GitHub for a newer version. Returns null if MintPDF is up to date. */
export async function checkForUpdate(): Promise<Update | null> {
  const update = await check({ timeout: 30_000 });
  localStorage.setItem(LAST_KEY, String(Date.now()));
  found = update;
  return update;
}

/** Downloads, verifies and installs the update, then restarts MintPDF. */
export async function installAndRestart(update: Update, onProgress: (fraction: number | null) => void): Promise<void> {
  let total = 0;
  let received = 0;
  await update.downloadAndInstall((event) => {
    if (event.event === "Started") total = event.data.contentLength ?? 0;
    else if (event.event === "Progress") {
      received += event.data.chunkLength;
      onProgress(total ? received / total : null);
    }
  });
  await relaunch();
}
