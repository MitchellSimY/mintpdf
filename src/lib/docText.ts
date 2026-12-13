/** Extracts the text of PDF pages with pdf.js. */
import type { PDFDocumentProxy } from "pdfjs-dist";
import type { PageText } from "./rag";

/** The parts of a pdf.js text item that matter for joining text. */
export interface TextPiece {
  str: string;
  hasEOL?: boolean;
  /** [a, b, c, d, x, y] */
  transform?: number[];
  width?: number;
  height?: number;
}

/**
 * Joins pdf.js text items into readable text: newlines where lines end, and a
 * space between pieces on the same line that are visibly apart.
 */
export function joinTextItems(items: TextPiece[]): string {
  let out = "";
  let prev: TextPiece | null = null;
  for (const item of items) {
    if (prev && !prev.hasEOL && item.str && !/\s$/.test(out) && !/^\s/.test(item.str)) {
      const px = prev.transform?.[4];
      const py = prev.transform?.[5];
      const x = item.transform?.[4];
      const y = item.transform?.[5];
      const size = Math.abs(item.transform?.[3] ?? item.height ?? 10) || 10;
      if (px !== undefined && x !== undefined && py !== undefined && y !== undefined) {
        const gap = x - (px + (prev.width ?? 0));
        if (Math.abs(y - py) > size * 0.5) out += "\n";
        else if (gap > size * 0.15) out += " ";
      }
    }
    out += item.str;
    if (item.hasEOL) out += "\n";
    prev = item;
  }
  return out
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Below this many characters a page probably needs OCR (it's a scan or a picture). */
export const MIN_TEXT_CHARS = 25;

export async function extractPageText(doc: PDFDocumentProxy, pageIndex: number): Promise<string> {
  const page = await doc.getPage(pageIndex + 1);
  const content = await page.getTextContent();
  return joinTextItems(content.items.filter((i): i is TextPiece & typeof i => "str" in i));
}

/** Text of every page; calls `onProgress(done, total)` as it goes. */
export async function extractAllText(
  doc: PDFDocumentProxy,
  onProgress?: (done: number, total: number) => void,
  signal?: AbortSignal,
): Promise<PageText[]> {
  const pages: PageText[] = [];
  for (let i = 0; i < doc.numPages; i++) {
    if (signal?.aborted) throw new DOMException("Cancelled", "AbortError");
    pages.push({ page: i + 1, text: await extractPageText(doc, i) });
    onProgress?.(i + 1, doc.numPages);
  }
  return pages;
}

/** SHA-256 of the file, as hex: identifies a document across opens. */
export async function fileHash(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes as Uint8Array<ArrayBuffer>);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
