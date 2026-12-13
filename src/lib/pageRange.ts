/**
 * Page ranges as people type them: "1-3, 5, 8-10".
 * Page numbers are 1-based in text and in the returned arrays.
 */

/**
 * Parses a range string into sorted, unique page numbers within 1..pageCount.
 * Incomplete or invalid parts (e.g. "4-", "x", "9-2") are ignored so the
 * selection can follow the text while the user is still typing.
 */
export function parsePageRange(input: string, pageCount: number): number[] {
  const pages = new Set<number>();

  for (const raw of input.split(",")) {
    const part = raw.trim();
    if (!part) continue;

    const range = /^(\d+)\s*-\s*(\d+)$/.exec(part);
    if (range) {
      const start = Number(range[1]);
      const end = Number(range[2]);
      if (start > end) continue;
      for (let n = Math.max(1, start); n <= Math.min(pageCount, end); n++) pages.add(n);
      continue;
    }

    if (/^\d+$/.test(part)) {
      const n = Number(part);
      if (n >= 1 && n <= pageCount) pages.add(n);
    }
  }

  return [...pages].sort((a, b) => a - b);
}

/** Formats page numbers back into the shortest range string: [1,2,3,5] → "1-3, 5". */
export function formatPageRange(pageNumbers: Iterable<number>): string {
  const sorted = [...new Set(pageNumbers)].sort((a, b) => a - b);
  const parts: string[] = [];

  let i = 0;
  while (i < sorted.length) {
    const start = sorted[i];
    let end = start;
    while (i + 1 < sorted.length && sorted[i + 1] === end + 1) end = sorted[++i];
    parts.push(start === end ? `${start}` : `${start}-${end}`);
    i++;
  }

  return parts.join(", ");
}
