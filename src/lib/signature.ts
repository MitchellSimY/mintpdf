import type { SignatureImage } from "./pdfOps";

/** A signature the user created this session. Kept in memory only, never saved to disk. */
export interface SavedSignature extends SignatureImage {
  dataUrl: string;
  /** width / height of the trimmed image. */
  aspect: number;
}

export const INK_COLORS = [
  { name: "Black", value: "#111827" },
  { name: "Blue", value: "#1d4ed8" },
];

export const SIGNATURE_FONTS = ["Caveat", "Dancing Script", "Pacifico", "Sacramento"];

let nextId = 1;

/** Crops a canvas to its non-transparent pixels (plus padding) and returns it as a PNG signature. */
export async function canvasToSignature(source: HTMLCanvasElement, padding = 8): Promise<SavedSignature | null> {
  const ctx = source.getContext("2d");
  if (!ctx) return null;
  const { width, height } = source;
  const pixels = ctx.getImageData(0, 0, width, height).data;

  let top = height;
  let left = width;
  let right = -1;
  let bottom = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (pixels[(y * width + x) * 4 + 3] > 8) {
        if (x < left) left = x;
        if (x > right) right = x;
        if (y < top) top = y;
        if (y > bottom) bottom = y;
      }
    }
  }
  if (right < 0) return null; // nothing drawn

  left = Math.max(0, left - padding);
  top = Math.max(0, top - padding);
  right = Math.min(width - 1, right + padding);
  bottom = Math.min(height - 1, bottom + padding);
  const w = right - left + 1;
  const h = bottom - top + 1;

  const out = document.createElement("canvas");
  out.width = w;
  out.height = h;
  out.getContext("2d")!.drawImage(source, left, top, w, h, 0, 0, w, h);

  const blob = await new Promise<Blob | null>((resolve) => out.toBlob(resolve, "image/png"));
  if (!blob) return null;
  return {
    id: `sig${nextId++}`,
    png: new Uint8Array(await blob.arrayBuffer()),
    dataUrl: out.toDataURL("image/png"),
    aspect: w / h,
  };
}

/** Renders typed text in a handwriting font as a signature image. */
export async function textToSignature(text: string, font: string, color: string): Promise<SavedSignature | null> {
  const value = text.trim();
  if (!value) return null;
  const size = 120;
  const css = `${size}px "${font}"`;
  await document.fonts.load(css, value);

  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d")!;
  ctx.font = css;
  const width = Math.ceil(ctx.measureText(value).width) + size;
  canvas.width = width;
  canvas.height = Math.ceil(size * 2);

  ctx.font = css; // resizing a canvas resets its state
  ctx.fillStyle = color;
  ctx.textBaseline = "middle";
  ctx.fillText(value, size / 2, canvas.height / 2);
  return canvasToSignature(canvas, 12);
}
