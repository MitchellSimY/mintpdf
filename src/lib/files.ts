import { invoke } from "@tauri-apps/api/core";

export { fileName } from "./paths";

/** Reads a file from disk as raw bytes (binary IPC, no JSON encoding). */
export async function readFile(path: string): Promise<Uint8Array> {
  const buffer = await invoke<ArrayBuffer>("read_file", { path });
  return new Uint8Array(buffer);
}

/** Writes bytes to disk. The file is replaced atomically. */
export async function writeFile(path: string, bytes: Uint8Array): Promise<void> {
  await invoke("write_file", bytes, {
    headers: { "x-mintpdf-path": encodeURIComponent(path) },
  });
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB"];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${value.toFixed(value < 10 ? 1 : 0)} ${units[unit]}`;
}
