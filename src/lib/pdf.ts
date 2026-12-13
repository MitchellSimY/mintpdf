/** True if the bytes look like a PDF (`%PDF-` within the first 1 KB, as the spec allows). */
export function looksLikePdf(bytes: Uint8Array): boolean {
  const head = new TextDecoder("latin1").decode(bytes.subarray(0, 1024));
  return head.includes("%PDF-");
}
