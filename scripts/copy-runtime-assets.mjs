// Copies runtime files that must be served locally so MintPDF works offline:
// - pdf.js data (character maps, standard fonts, WebAssembly image decoders, ICC profiles)
// - tesseract.js worker and OCR engine (LSTM-only builds; language data is downloaded on request)
// Runs automatically before `npm run dev` and `npm run build`.
import { cpSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const pkgDir = (name) => dirname(require.resolve(`${name}/package.json`));

function copy(from, to) {
  if (!existsSync(from)) throw new Error(`Missing ${from}`);
  cpSync(from, to, { recursive: true });
}

const pdfjsOut = join(root, "public", "pdfjs");
rmSync(pdfjsOut, { recursive: true, force: true });
mkdirSync(pdfjsOut, { recursive: true });
for (const folder of ["cmaps", "standard_fonts", "wasm", "iccs"]) {
  copy(join(pkgDir("pdfjs-dist"), folder), join(pdfjsOut, folder));
}

const ocrOut = join(root, "public", "tesseract");
rmSync(ocrOut, { recursive: true, force: true });
mkdirSync(ocrOut, { recursive: true });
copy(join(pkgDir("tesseract.js"), "dist", "worker.min.js"), join(ocrOut, "worker.min.js"));
for (const core of ["tesseract-core-lstm.wasm.js", "tesseract-core-simd-lstm.wasm.js", "tesseract-core-relaxedsimd-lstm.wasm.js"]) {
  copy(join(pkgDir("tesseract.js-core"), core), join(ocrOut, core));
}

console.log("Copied pdf.js and tesseract.js assets to public/");
