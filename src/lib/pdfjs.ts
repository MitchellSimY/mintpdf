/**
 * pdf.js setup and rendering helpers.
 * All pdf.js data files are served locally from /pdfjs (see scripts/copy-pdfjs-assets.mjs).
 */
import {
  GlobalWorkerOptions,
  getDocument,
  type PDFDocumentLoadingTask,
  type PDFDocumentProxy,
  type PDFPageProxy,
} from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { PdfError } from "./pdfOps";

GlobalWorkerOptions.workerSrc = workerUrl;

const assetUrl = (folder: string) => new URL(`pdfjs/${folder}/`, document.baseURI).href;

export interface OpenedPdf {
  task: PDFDocumentLoadingTask;
  doc: PDFDocumentProxy;
}

/** Opens a PDF for viewing. The bytes are copied, because pdf.js takes ownership of what it's given. */
export async function openPdf(bytes: Uint8Array): Promise<OpenedPdf> {
  const task = getDocument({
    data: bytes.slice(),
    cMapUrl: assetUrl("cmaps"),
    cMapPacked: true,
    standardFontDataUrl: assetUrl("standard_fonts"),
    wasmUrl: assetUrl("wasm"),
    iccUrl: assetUrl("iccs"),
    enableXfa: false,
  });
  try {
    return { task, doc: await task.promise };
  } catch (e) {
    void task.destroy();
    const name = e instanceof Error ? e.name : "";
    if (name === "PasswordException") {
      throw new PdfError("This PDF is password-protected. MintPDF can't open protected files yet.");
    }
    throw new PdfError("This file isn't a valid PDF, or it's damaged.");
  }
}

/** Page size in CSS points as displayed (rotation applied), plus extra rotation. */
export function pageSize(page: PDFPageProxy, extraRotation = 0) {
  const viewport = page.getViewport({ scale: 1, rotation: (page.rotate + extraRotation) % 360 });
  return { width: viewport.width, height: viewport.height };
}

/**
 * Renders a page into a canvas at `cssWidth` CSS pixels wide, sharp on high-DPI screens.
 * Pass an AbortSignal to cancel when the page scrolls away.
 */
export async function renderToCanvas(
  page: PDFPageProxy,
  canvas: HTMLCanvasElement,
  cssWidth: number,
  signal?: AbortSignal,
) {
  const base = page.getViewport({ scale: 1 });
  const scale = cssWidth / base.width;
  const ratio = Math.min(window.devicePixelRatio || 1, 3);
  const viewport = page.getViewport({ scale: scale * ratio });

  canvas.width = Math.floor(viewport.width);
  canvas.height = Math.floor(viewport.height);

  const task = page.render({ canvas, viewport, background: "#ffffff" });
  const abort = () => task.cancel();
  signal?.addEventListener("abort", abort, { once: true });
  try {
    await task.promise;
  } finally {
    signal?.removeEventListener("abort", abort);
  }
  return { scale, viewport: page.getViewport({ scale }) };
}

// ---------------------------------------------------------------------------
// Thumbnails: rendered once, cached as object URLs, at most two at a time.
// ---------------------------------------------------------------------------

const thumbnailCache = new Map<string, Promise<string>>();
let running = 0;
const waiting: (() => void)[] = [];

async function withSlot<T>(fn: () => Promise<T>): Promise<T> {
  if (running >= 2) await new Promise<void>((resolve) => waiting.push(resolve));
  running++;
  try {
    return await fn();
  } finally {
    running--;
    waiting.shift()?.();
  }
}

/** Returns an object URL for a page thumbnail `width` CSS pixels wide (page's own rotation applied). */
export function thumbnailUrl(fileId: string, doc: PDFDocumentProxy, pageIndex: number, width: number): Promise<string> {
  const key = `${fileId}:${pageIndex}:${width}`;
  let url = thumbnailCache.get(key);
  if (!url) {
    url = withSlot(async () => {
      const page = await doc.getPage(pageIndex + 1);
      const canvas = document.createElement("canvas");
      await renderToCanvas(page, canvas, width);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
      if (!blob) throw new Error("Could not create thumbnail");
      return URL.createObjectURL(blob);
    });
    url.catch(() => thumbnailCache.delete(key));
    thumbnailCache.set(key, url);
  }
  return url;
}

/** Frees cached thumbnails for a file that was closed. */
export function forgetThumbnails(fileId: string) {
  for (const [key, url] of thumbnailCache) {
    if (key.startsWith(`${fileId}:`)) {
      thumbnailCache.delete(key);
      url.then(URL.revokeObjectURL, () => {});
    }
  }
}
