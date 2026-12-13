/**
 * Parses a model answer (a small subset of Markdown) into blocks and inline
 * parts, recognising page citations such as [p. 3], [pp. 4-5], [3, 7] or (p. 2).
 * The result is rendered as React elements, never as raw HTML.
 */

export type Inline =
  | { type: "text"; value: string }
  | { type: "bold"; value: string }
  | { type: "italic"; value: string }
  | { type: "code"; value: string }
  | { type: "cite"; value: string; pages: number[] };

export type Block =
  | { type: "heading"; inline: Inline[] }
  | { type: "paragraph"; inline: Inline[] }
  | { type: "list"; ordered: boolean; items: Inline[][] };

const PAGE_LIST = String.raw`\d+(?:\s*(?:[-–,]|and)\s*\d+)*`;
const CITE = new RegExp(
  String.raw`\[(?:(?:pp?\.?|pages?)\s*)?(${PAGE_LIST})\]|\((?:pp?\.|pages?)\s*(${PAGE_LIST})\)`,
  "gi",
);

/** "4-6, 9" → [4, 5, 6, 9]. Ranges are capped so a typo can't create thousands of chips. */
export function parsePageList(list: string): number[] {
  const pages: number[] = [];
  for (const part of list.split(/\s*(?:,|and)\s*/i)) {
    const range = /^(\d+)\s*[-–]\s*(\d+)$/.exec(part.trim());
    if (range) {
      const [a, b] = [Number(range[1]), Number(range[2])];
      for (let p = a; p <= Math.min(b, a + 50); p++) pages.push(p);
    } else if (/^\d+$/.test(part.trim())) {
      pages.push(Number(part.trim()));
    }
  }
  return [...new Set(pages)];
}

function parseEmphasis(text: string): Inline[] {
  const out: Inline[] = [];
  const pattern = /\*\*([^*]+)\*\*|__([^_]+)__|`([^`]+)`|\*([^*\s][^*]*)\*/g;
  let last = 0;
  for (const m of text.matchAll(pattern)) {
    if (m.index! > last) out.push({ type: "text", value: text.slice(last, m.index) });
    if (m[1] ?? m[2]) out.push({ type: "bold", value: (m[1] ?? m[2])! });
    else if (m[3]) out.push({ type: "code", value: m[3] });
    else out.push({ type: "italic", value: m[4] });
    last = m.index! + m[0].length;
  }
  if (last < text.length) out.push({ type: "text", value: text.slice(last) });
  return out;
}

export function parseInline(text: string, pageCount = Infinity): Inline[] {
  const out: Inline[] = [];
  let last = 0;
  for (const m of text.matchAll(CITE)) {
    const pages = parsePageList(m[1] ?? m[2]).filter((p) => p >= 1 && p <= pageCount);
    if (pages.length === 0) continue; // not a real page: leave the text as written
    if (m.index! > last) out.push(...parseEmphasis(text.slice(last, m.index)));
    out.push({ type: "cite", value: m[0], pages });
    last = m.index! + m[0].length;
  }
  if (last < text.length) out.push(...parseEmphasis(text.slice(last)));
  return out;
}

export function parseAnswer(text: string, pageCount = Infinity): Block[] {
  const blocks: Block[] = [];
  let paragraph: string[] = [];

  const flush = () => {
    if (paragraph.length) blocks.push({ type: "paragraph", inline: parseInline(paragraph.join(" "), pageCount) });
    paragraph = [];
  };

  for (const raw of text.split("\n")) {
    const line = raw.trim();
    const bullet = /^[-*•]\s+(.*)$/.exec(line);
    const numbered = /^\d+[.)]\s+(.*)$/.exec(line);
    const heading = /^#{1,6}\s+(.*)$/.exec(line);

    if (!line) {
      flush();
    } else if (heading) {
      flush();
      blocks.push({ type: "heading", inline: parseInline(heading[1], pageCount) });
    } else if (bullet || numbered) {
      flush();
      const ordered = !!numbered;
      const item = parseInline((bullet ?? numbered)![1], pageCount);
      const prev = blocks[blocks.length - 1];
      if (prev?.type === "list" && prev.ordered === ordered) prev.items.push(item);
      else blocks.push({ type: "list", ordered, items: [item] });
    } else {
      paragraph.push(line);
    }
  }
  flush();
  return blocks;
}

/** Groups pages into runs for display: [1,2,3,7] → [{from:1,to:3},{from:7,to:7}]. */
export function pageRuns(pages: number[]): { from: number; to: number }[] {
  const sorted = [...new Set(pages)].sort((a, b) => a - b);
  const runs: { from: number; to: number }[] = [];
  for (const p of sorted) {
    const last = runs[runs.length - 1];
    if (last && p === last.to + 1) last.to = p;
    else runs.push({ from: p, to: p });
  }
  return runs;
}
