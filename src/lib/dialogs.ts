import { invoke } from "@tauri-apps/api/core";
import { open, save } from "@tauri-apps/plugin-dialog";
import { writeFile } from "./files";
import { folderOf, joinPath, safeFileName, withPdfExtension } from "./paths";

export { baseName } from "./paths";

const PDF_FILTER = [{ name: "PDF", extensions: ["pdf"] }];

/** Asks the user for one or more PDFs. Returns [] if cancelled. */
export async function pickPdfs(multiple: boolean): Promise<string[]> {
  const result = await open({ multiple, directory: false, filters: PDF_FILTER });
  if (!result) return [];
  return Array.isArray(result) ? result : [result];
}

/**
 * Asks where to save a PDF, starting in the folder of `nearFile` (usually the original PDF).
 * Returns null if cancelled. Always ends in `.pdf`.
 */
export async function pickSavePath(defaultName: string, nearFile?: string): Promise<string | null> {
  const name = withPdfExtension(safeFileName(defaultName));
  const folder = nearFile ? folderOf(nearFile) : "";
  const path = await save({ defaultPath: folder ? joinPath(folder, name) : name, filters: PDF_FILTER });
  if (!path) return null;
  return withPdfExtension(path);
}

/** Asks for a folder, starting in the folder of `nearFile`. Returns null if cancelled. */
export async function pickFolder(nearFile?: string): Promise<string | null> {
  const folder = nearFile ? folderOf(nearFile) : "";
  const result = await open({ directory: true, multiple: false, defaultPath: folder || undefined });
  return typeof result === "string" ? result : null;
}

/**
 * Saves several PDFs into a folder without overwriting anything:
 * if "Report - page 1.pdf" exists, it becomes "Report - page 1 (2).pdf".
 * Returns the paths written.
 */
export async function saveFilesToFolder(
  folder: string,
  files: { name: string; bytes: Uint8Array }[],
): Promise<string[]> {
  // Paths already used in this batch (case-insensitive, as on Windows and macOS).
  const used = new Set<string>();
  const isFree = async (path: string) =>
    !used.has(path.toLowerCase()) && (await invoke<string[]>("existing_paths", { paths: [path] })).length === 0;

  const written: string[] = [];
  for (const file of files) {
    const wanted = joinPath(folder, withPdfExtension(safeFileName(file.name)));
    let path = wanted;
    for (let n = 2; !(await isFree(path)); n++) path = wanted.replace(/\.pdf$/i, ` (${n}).pdf`);

    await writeFile(path, file.bytes);
    used.add(path.toLowerCase());
    written.push(path);
  }
  return written;
}
