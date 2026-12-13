/**
 * OCR for scanned pages with tesseract.js. The worker and engine ship with the
 * app (public/tesseract). Language packs are downloaded on request by the Rust
 * side, checked by SHA-256, and served to the worker at mintpdf-ocr://.
 */
import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { createWorker, OEM } from "tesseract.js";
import { renderToCanvas } from "./pdfjs";

export interface OcrLanguage {
  code: string;
  name: string;
  size: number;
  installed: boolean;
}

export const ocrLanguages = () => invoke<OcrLanguage[]>("ocr_languages");
export const downloadOcrLanguage = (code: string) => invoke<void>("ocr_download_language", { code });

const asset = (path: string) => new URL(path, document.baseURI).href;

/** A sensible OCR language for this computer's language setting. */
export function defaultOcrLanguage(locale = navigator.language): string {
  const map: Record<string, string> = {
    es: "spa",
    fr: "fra",
    de: "deu",
    pt: "por",
    it: "ita",
    nl: "nld",
    pl: "pol",
    ru: "rus",
    uk: "ukr",
    tr: "tur",
    ja: "jpn",
    ko: "kor",
    ar: "ara",
    hi: "hin",
  };
  const lower = locale.toLowerCase();
  if (lower.startsWith("zh")) return /tw|hk|hant/.test(lower) ? "chi_tra" : "chi_sim";
  return map[lower.slice(0, 2)] ?? "eng";
}

/** Renders pages at about 200 DPI (capped for very large pages) and reads them. */
export async function ocrPages(
  doc: PDFDocumentProxy,
  pageIndices: number[],
  language: string,
  onProgress: (done: number, total: number) => void,
  signal: AbortSignal,
): Promise<Map<number, string>> {
  // "http://mintpdf-ocr.localhost/" on Windows, "mintpdf-ocr://localhost/" elsewhere.
  const langPath = convertFileSrc("", "mintpdf-ocr");
  let failed: (reason: Error) => void = () => {};
  const failure = new Promise<never>((_, reject) => (failed = reject));
  const timeout = setTimeout(() => failed(new Error("The text recognition engine didn't start.")), 60_000);
  let worker: Awaited<ReturnType<typeof createWorker>>;
  try {
    worker = await Promise.race([
      createWorker(language, OEM.LSTM_ONLY, {
        workerPath: asset("tesseract/worker.min.js"),
        corePath: asset("tesseract/"),
        langPath,
        gzip: true,
        workerBlobURL: false,
        cacheMethod: "none",
        // Startup errors inside the worker don't always reject createWorker; surface them.
        errorHandler: (e: unknown) => failed(e instanceof Error ? e : new Error(String(e))),
      }),
      failure,
    ]);
  } finally {
    clearTimeout(timeout);
  }

  const results = new Map<number, string>();
  try {
    onProgress(0, pageIndices.length);
    for (const [i, index] of pageIndices.entries()) {
      if (signal.aborted) break;
      const page = await doc.getPage(index + 1);
      const base = page.getViewport({ scale: 1 });
      const scale = Math.min(200 / 72, 3500 / Math.max(base.width, base.height));
      const canvas = document.createElement("canvas");
      // renderToCanvas multiplies by the screen's pixel ratio; undo that for a fixed DPI.
      await renderToCanvas(page, canvas, (base.width * scale) / Math.min(window.devicePixelRatio || 1, 3), signal);
      const { data: result } = await Promise.race([worker.recognize(canvas), failure]);
      results.set(index, result.text.trim());
      canvas.width = 0;
      onProgress(i + 1, pageIndices.length);
    }
  } finally {
    await worker.terminate();
  }
  return results;
}
