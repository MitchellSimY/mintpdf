/**
 * PDF editing operations (pdf-lib). Pure functions: bytes in, bytes out.
 * No UI or Tauri code here, so everything can be unit-tested.
 */
import { PDFDocument, degrees, type PDFPage } from "pdf-lib";

/** One page of an output document: which source file, which page, extra rotation. */
export interface PageRef {
  /** Index into the `sources` array. */
  source: number;
  /** 0-based page index within that source. */
  index: number;
  /** Rotation to add on top of the page's own rotation (multiple of 90). */
  rotation: number;
}

/** A user-friendly error that the UI can show as-is. */
export class PdfError extends Error {}

export function normalizeRotation(angle: number): number {
  return (((Math.round(angle / 90) * 90) % 360) + 360) % 360;
}

async function load(bytes: Uint8Array): Promise<PDFDocument> {
  try {
    return await PDFDocument.load(bytes, { updateMetadata: false });
  } catch (e) {
    if (e instanceof Error && e.name === "EncryptedPDFError") {
      throw new PdfError("This PDF is password-protected. MintPDF can't edit protected files yet.");
    }
    throw new PdfError("This PDF couldn't be read. It may be damaged.");
  }
}

function stamp(doc: PDFDocument) {
  doc.setProducer("MintPDF");
  doc.setCreator("MintPDF");
}

/**
 * Copies the requested pages into `out`, in order.
 *
 * pdf-lib duplicates shared resources (fonts, images) on every copyPages call,
 * so pages are copied in as few calls per source as possible. A page used more
 * than once needs its own copy (each copy can have its own rotation), so the
 * n-th use of a page goes into the n-th batch for its source.
 */
async function copyInto(out: PDFDocument, sources: PDFDocument[], pages: PageRef[]): Promise<PDFPage[]> {
  const result: PDFPage[] = new Array(pages.length);
  const batches = new Map<string, number[]>(); // "source:occurrence" -> output positions
  const seen = new Map<string, number>(); // "source:index" -> times used so far

  pages.forEach((ref, position) => {
    if (!sources[ref.source]) throw new PdfError("A source file is missing.");
    if (ref.index < 0 || ref.index >= sources[ref.source].getPageCount()) {
      throw new PdfError(`Page ${ref.index + 1} doesn't exist in this file.`);
    }
    const pageKey = `${ref.source}:${ref.index}`;
    const occurrence = seen.get(pageKey) ?? 0;
    seen.set(pageKey, occurrence + 1);
    const batchKey = `${ref.source}:${occurrence}`;
    batches.set(batchKey, [...(batches.get(batchKey) ?? []), position]);
  });

  for (const [batchKey, positions] of batches) {
    const source = sources[Number(batchKey.split(":")[0])];
    const copied = await out.copyPages(
      source,
      positions.map((p) => pages[p].index),
    );
    positions.forEach((p, i) => (result[p] = copied[i]));
  }

  pages.forEach((ref, position) => {
    const page = result[position];
    const rotation = normalizeRotation(page.getRotation().angle + ref.rotation);
    page.setRotation(degrees(rotation));
    out.addPage(page);
  });

  return result;
}

/** Builds one PDF from pages of one or more source PDFs (split, merge, reorder, rotate, delete). */
export async function buildPdf(sources: Uint8Array[], pages: PageRef[]): Promise<Uint8Array> {
  if (pages.length === 0) throw new PdfError("Choose at least one page.");
  const used = [...new Set(pages.map((p) => p.source))];
  const loaded: PDFDocument[] = [];
  for (const s of used) loaded[s] = await load(sources[s]);

  const out = await PDFDocument.create();
  stamp(out);
  await copyInto(out, loaded, pages);
  return out.save();
}

/** Builds one single-page PDF per page ref (split into separate files). Each source is parsed once. */
export async function buildSinglePagePdfs(sources: Uint8Array[], pages: PageRef[]): Promise<Uint8Array[]> {
  if (pages.length === 0) throw new PdfError("Choose at least one page.");
  const used = [...new Set(pages.map((p) => p.source))];
  const loaded: PDFDocument[] = [];
  for (const s of used) loaded[s] = await load(sources[s]);

  const results: Uint8Array[] = [];
  for (const ref of pages) {
    const out = await PDFDocument.create();
    stamp(out);
    await copyInto(out, loaded, [ref]);
    results.push(await out.save());
  }
  return results;
}

// ---------------------------------------------------------------------------
// Signatures
// ---------------------------------------------------------------------------

/** A rectangle in the page as the user sees it (rotation applied), as fractions 0..1, origin top-left. */
export interface DisplayRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PdfBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Where to draw an image in PDF user space so it appears upright at `rect` on screen. */
export interface PdfPlacement {
  x: number;
  y: number;
  width: number;
  height: number;
  /** Counter-clockwise rotation in degrees, as pdf-lib's drawImage expects. */
  rotate: number;
}

/**
 * Maps a rectangle on the displayed page to PDF coordinates.
 *
 * `box` is the page's crop box (what viewers show) and `rotation` its /Rotate
 * value. Viewers turn the page clockwise by `rotation`, so the image is drawn
 * rotated counter-clockwise by the same amount to look upright on screen.
 */
export function displayRectToPdf(rect: DisplayRect, box: PdfBox, rotation: number): PdfPlacement {
  const r = normalizeRotation(rotation);
  const W = box.width;
  const H = box.height;
  const quarterTurn = r === 90 || r === 270;
  const displayW = quarterTurn ? H : W;
  const displayH = quarterTurn ? W : H;

  // The image's own bottom-left corner, in display points (y down).
  const u = rect.x * displayW;
  const v = (rect.y + rect.height) * displayH;

  let px: number;
  let py: number;
  switch (r) {
    case 90:
      px = v;
      py = u;
      break;
    case 180:
      px = W - u;
      py = v;
      break;
    case 270:
      px = W - v;
      py = H - u;
      break;
    default:
      px = u;
      py = H - v;
  }

  return {
    x: box.x + px,
    y: box.y + py,
    width: rect.width * displayW,
    height: rect.height * displayH,
    rotate: r,
  };
}

export interface SignatureImage {
  id: string;
  /** PNG bytes with a transparent background. */
  png: Uint8Array;
}

export interface SignaturePlacement {
  id: string;
  /** 0-based page index. */
  pageIndex: number;
  rect: DisplayRect;
  image: SignatureImage;
}

/** Draws signature images onto a PDF. Each distinct image is embedded once. */
export async function signPdf(bytes: Uint8Array, placements: SignaturePlacement[]): Promise<Uint8Array> {
  if (placements.length === 0) throw new PdfError("Add a signature first.");
  const doc = await load(bytes);
  const embedded = new Map<string, Awaited<ReturnType<PDFDocument["embedPng"]>>>();

  for (const placement of placements) {
    if (placement.pageIndex < 0 || placement.pageIndex >= doc.getPageCount()) {
      throw new PdfError(`Page ${placement.pageIndex + 1} doesn't exist in this file.`);
    }
    let image = embedded.get(placement.image.id);
    if (!image) {
      image = await doc.embedPng(placement.image.png);
      embedded.set(placement.image.id, image);
    }

    const page = doc.getPage(placement.pageIndex);
    const target = displayRectToPdf(placement.rect, page.getCropBox(), page.getRotation().angle);
    page.drawImage(image, {
      x: target.x,
      y: target.y,
      width: target.width,
      height: target.height,
      rotate: degrees(target.rotate),
    });
  }

  return doc.save();
}
