import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { PDFDocument, degrees } from "pdf-lib";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import { beforeAll, describe, expect, it } from "vitest";
import {
  PdfError,
  buildPdf,
  buildSinglePagePdfs,
  displayRectToPdf,
  normalizeRotation,
  signPdf,
  type DisplayRect,
} from "./pdfOps";

const require = createRequire(import.meta.url);

beforeAll(() => {
  pdfjs.GlobalWorkerOptions.workerSrc = pathToFileURL(require.resolve("pdfjs-dist/legacy/build/pdf.worker.mjs")).href;
});

// A 1x1 transparent PNG.
const PNG = Uint8Array.from(
  atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=="),
  (c) => c.charCodeAt(0),
);

/** Makes a PDF whose pages have the given sizes (and optional rotation). */
async function makePdf(pages: { w: number; h: number; rotate?: number }[]): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  for (const p of pages) {
    const page = doc.addPage([p.w, p.h]);
    if (p.rotate) page.setRotation(degrees(p.rotate));
  }
  return doc.save();
}

async function pagesOf(bytes: Uint8Array) {
  const doc = await PDFDocument.load(bytes);
  return doc.getPages().map((p) => ({ ...p.getSize(), rotation: p.getRotation().angle }));
}

describe("normalizeRotation", () => {
  it("wraps into 0..270", () => {
    expect(normalizeRotation(450)).toBe(90);
    expect(normalizeRotation(-90)).toBe(270);
    expect(normalizeRotation(360)).toBe(0);
  });
});

describe("buildPdf", () => {
  it("combines pages from several files in order, adding rotation", async () => {
    const a = await makePdf([
      { w: 100, h: 200 },
      { w: 110, h: 210, rotate: 90 },
    ]);
    const b = await makePdf([{ w: 300, h: 400 }]);

    const out = await buildPdf(
      [a, b],
      [
        { source: 1, index: 0, rotation: 0 },
        { source: 0, index: 1, rotation: 90 }, // already 90 → 180
        { source: 0, index: 0, rotation: 270 },
        { source: 0, index: 1, rotation: 0 }, // same page used twice
      ],
    );

    expect(await pagesOf(out)).toEqual([
      { width: 300, height: 400, rotation: 0 },
      { width: 110, height: 210, rotation: 180 },
      { width: 100, height: 200, rotation: 270 },
      { width: 110, height: 210, rotation: 90 },
    ]);
  });

  it("rejects an empty selection and unreadable files", async () => {
    const a = await makePdf([{ w: 100, h: 100 }]);
    await expect(buildPdf([a], [])).rejects.toBeInstanceOf(PdfError);
    await expect(buildPdf([new Uint8Array([1, 2, 3])], [{ source: 0, index: 0, rotation: 0 }])).rejects.toBeInstanceOf(
      PdfError,
    );
    await expect(buildPdf([a], [{ source: 0, index: 5, rotation: 0 }])).rejects.toThrow("Page 6");
  });
});

describe("buildSinglePagePdfs", () => {
  it("makes one file per page", async () => {
    const a = await makePdf([
      { w: 100, h: 200 },
      { w: 300, h: 400 },
    ]);
    const files = await buildSinglePagePdfs(
      [a],
      [
        { source: 0, index: 1, rotation: 90 },
        { source: 0, index: 0, rotation: 0 },
      ],
    );
    expect(files).toHaveLength(2);
    expect(await pagesOf(files[0])).toEqual([{ width: 300, height: 400, rotation: 90 }]);
    expect(await pagesOf(files[1])).toEqual([{ width: 100, height: 200, rotation: 0 }]);
  });
});

describe("displayRectToPdf", () => {
  const rect: DisplayRect = { x: 0.1, y: 0.2, width: 0.3, height: 0.1 };

  // Checks the mapping against pdf.js's own viewport transform: the drawn
  // image's corners must land exactly on the on-screen rectangle's corners.
  for (const rotation of [0, 90, 180, 270]) {
    it(`matches what pdf.js displays at ${rotation}°`, async () => {
      const doc = await PDFDocument.create();
      const page = doc.addPage([600, 800]);
      page.setCropBox(50, 40, 500, 700);
      page.setRotation(degrees(rotation));
      const bytes = await doc.save();

      const task = pdfjs.getDocument({ data: bytes.slice() });
      const pdf = await task.promise;
      const viewport = (await pdf.getPage(1)).getViewport({ scale: 1 });

      const t = displayRectToPdf(rect, { x: 50, y: 40, width: 500, height: 700 }, rotation);
      const rad = (t.rotate * Math.PI) / 180;
      const ex = [Math.cos(rad), Math.sin(rad)];
      const ey = [-Math.sin(rad), Math.cos(rad)];

      const toScreen = (px: number, py: number) => {
        const [u, v] = viewport.convertToViewportPoint(px, py);
        return [u / viewport.width, v / viewport.height];
      };

      const bottomLeft = toScreen(t.x, t.y);
      const bottomRight = toScreen(t.x + t.width * ex[0], t.y + t.width * ex[1]);
      const topLeft = toScreen(t.x + t.height * ey[0], t.y + t.height * ey[1]);

      const close = (a: number[], b: number[]) => {
        expect(a[0]).toBeCloseTo(b[0], 6);
        expect(a[1]).toBeCloseTo(b[1], 6);
      };
      close(bottomLeft, [rect.x, rect.y + rect.height]);
      close(bottomRight, [rect.x + rect.width, rect.y + rect.height]);
      close(topLeft, [rect.x, rect.y]);
      await task.destroy();
    });
  }
});

describe("signPdf", () => {
  it("draws the signature image on the right page", async () => {
    const bytes = await makePdf([
      { w: 600, h: 800 },
      { w: 600, h: 800 },
    ]);
    const image = { id: "sig", png: PNG };
    const out = await signPdf(bytes, [
      { id: "a", pageIndex: 1, rect: { x: 0.5, y: 0.8, width: 0.3, height: 0.1 }, image },
      { id: "b", pageIndex: 1, rect: { x: 0.1, y: 0.1, width: 0.3, height: 0.1 }, image },
    ]);

    const task = pdfjs.getDocument({ data: out.slice() });
    const pdf = await task.promise;
    const countImages = async (n: number) =>
      (await (await pdf.getPage(n)).getOperatorList()).fnArray.filter((f) => f === pdfjs.OPS.paintImageXObject).length;

    expect(pdf.numPages).toBe(2);
    expect(await countImages(1)).toBe(0);
    expect(await countImages(2)).toBe(2);
    await task.destroy();
  });

  it("requires at least one signature", async () => {
    const bytes = await makePdf([{ w: 100, h: 100 }]);
    await expect(signPdf(bytes, [])).rejects.toBeInstanceOf(PdfError);
  });
});
