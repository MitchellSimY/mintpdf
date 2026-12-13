/** File-path helpers that work with both Windows (`\`) and macOS/Linux (`/`) paths. */

/** Last path segment: "C:\\Docs\\a.pdf" → "a.pdf". */
export function fileName(path: string): string {
  return path.split(/[\\/]/).pop() ?? path;
}

/** Folder part: "C:\\Docs\\a.pdf" → "C:\\Docs"; "/home/me/a.pdf" → "/home/me"; "a.pdf" → "". */
export function folderOf(path: string): string {
  const cut = Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\"));
  return cut > 0 ? path.slice(0, cut) : "";
}

/** Joins a folder and a name with the folder's own separator. */
export function joinPath(folder: string, name: string): string {
  const sep = folder.includes("\\") || /^[A-Za-z]:$/.test(folder) ? "\\" : "/";
  return folder.endsWith("/") || folder.endsWith("\\") ? `${folder}${name}` : `${folder}${sep}${name}`;
}

export function withPdfExtension(name: string): string {
  return /\.pdf$/i.test(name) ? name : `${name}.pdf`;
}

/** "Report.pdf" → "Report". */
export function baseName(name: string): string {
  return name.replace(/\.pdf$/i, "");
}

/** Replaces characters that aren't allowed in file names on Windows, macOS or Linux. */
export function safeFileName(name: string): string {
  // eslint-disable-next-line no-control-regex
  return name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_").trim() || "document";
}
