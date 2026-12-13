/**
 * Picks which parts of a document to give the model.
 *
 * Short documents go in whole. Long ones are split into chunks and ranked
 * against the question with BM25 (keyword relevance), then the best chunks
 * that fit the context budget are sent in page order.
 */

export interface PageText {
  /** 1-based page number. */
  page: number;
  text: string;
}

export interface Chunk extends PageText {
  /** Position in the document, for stable ordering. */
  order: number;
}

/**
 * Rough token count. Latin text averages ~4 characters per token; CJK
 * characters are about one token each. Errs on the high side so we don't
 * overflow the model's context.
 */
export function estimateTokens(text: string): number {
  const cjk = text.match(/[぀-ヿ㐀-鿿가-힯豈-﫿]/g)?.length ?? 0;
  return Math.ceil(cjk + (text.length - cjk) / 3.2);
}

const CHUNK_CHARS = 1600;

/** Splits pages into chunks of about CHUNK_CHARS, breaking at paragraphs or sentences. */
export function chunkPages(pages: PageText[]): Chunk[] {
  const chunks: Chunk[] = [];
  for (const { page, text } of pages) {
    let rest = text.trim();
    while (rest.length > 0) {
      let cut = rest.length;
      if (rest.length > CHUNK_CHARS) {
        const window = rest.slice(0, CHUNK_CHARS);
        const breakAt = Math.max(window.lastIndexOf("\n\n"), window.lastIndexOf(". "), window.lastIndexOf("\n"));
        cut = breakAt > CHUNK_CHARS / 2 ? breakAt + 1 : CHUNK_CHARS;
      }
      const piece = rest.slice(0, cut).trim();
      if (piece) chunks.push({ page, text: piece, order: chunks.length });
      rest = rest.slice(cut).trim();
    }
  }
  return chunks;
}

const STOPWORDS = new Set(
  (
    "a an and are as at be but by can could did do does for from had has have how i if in into is it its " +
    "me my of on or our so than that the their them then there these they this to was we were what when " +
    "where which who why will with would you your about tell give show please document pdf page pages"
  ).split(" "),
);

export function tokenize(text: string): string[] {
  return (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter((w) => w.length > 1 && !STOPWORDS.has(w));
}

/** BM25 scores of each chunk for the query (k1 = 1.5, b = 0.75). */
export function bm25(query: string, chunks: Chunk[]): number[] {
  const terms = [...new Set(tokenize(query))];
  if (terms.length === 0 || chunks.length === 0) return chunks.map(() => 0);

  const docs = chunks.map((c) => tokenize(c.text));
  const avgLen = docs.reduce((n, d) => n + d.length, 0) / docs.length || 1;
  const df = new Map<string, number>();
  for (const doc of docs) for (const t of new Set(doc)) df.set(t, (df.get(t) ?? 0) + 1);

  return docs.map((doc) => {
    const tf = new Map<string, number>();
    for (const t of doc) tf.set(t, (tf.get(t) ?? 0) + 1);
    let score = 0;
    for (const term of terms) {
      const f = tf.get(term) ?? 0;
      if (!f) continue;
      const n = df.get(term) ?? 0;
      const idf = Math.log(1 + (docs.length - n + 0.5) / (n + 0.5));
      score += (idf * f * 2.5) / (f + 1.5 * (1 - 0.75 + (0.75 * doc.length) / avgLen));
    }
    return score;
  });
}

export interface DocumentContext {
  /** Text to give the model, with "[Page N]" markers. */
  text: string;
  /** True if only some passages were included. */
  partial: boolean;
  pages: number[];
}

/** Lays out chunks in page order with page markers. */
export function formatChunks(chunks: PageText[]): string {
  let out = "";
  let lastPage = -1;
  for (const c of chunks) {
    if (c.page !== lastPage) {
      out += `${out ? "\n\n" : ""}[Page ${c.page}]\n`;
      lastPage = c.page;
    } else {
      out += "\n…\n";
    }
    out += c.text;
  }
  return out;
}

/** True if the document's text is too long to give the model in one go within `budgetTokens`. */
export function exceedsBudget(pages: PageText[], budgetTokens: number): boolean {
  return estimateTokens(formatChunks(pages.filter((p) => p.text.trim()))) > budgetTokens;
}

/**
 * The document text to send with a question, within `budgetTokens`.
 * The whole document if it fits; otherwise the most relevant chunks
 * (plus the opening chunk, which usually says what the document is).
 */
export function buildContext(pages: PageText[], question: string, budgetTokens: number): DocumentContext {
  const withText = pages.filter((p) => p.text.trim());
  if (!exceedsBudget(withText, budgetTokens)) {
    return { text: formatChunks(withText), partial: false, pages: withText.map((p) => p.page) };
  }

  const chunks = chunkPages(withText);
  const scores = bm25(question, chunks);
  const ranked = chunks
    .map((c, i) => ({ c, score: scores[i] }))
    .sort((a, b) => b.score - a.score || a.c.order - b.c.order)
    .map((x) => x.c);
  // Best match first, then the opening chunk: it often names the document,
  // its parties, dates and purpose. Then the remaining matches.
  const opening = chunks[0];
  const others = ranked.filter((c) => c !== opening);
  const priority = [...others.slice(0, 1), opening, ...others.slice(1)];

  const chosen: Chunk[] = [];
  let used = 0;
  for (const chunk of priority) {
    const cost = estimateTokens(chunk.text) + 8;
    if (used + cost > budgetTokens) continue;
    chosen.push(chunk);
    used += cost;
  }
  chosen.sort((a, b) => a.order - b.order);
  return { text: formatChunks(chosen), partial: true, pages: [...new Set(chosen.map((c) => c.page))] };
}

/** Splits pages into consecutive groups that each fit `budgetTokens` (for summarizing long documents). */
export function groupForSummary(pages: PageText[], budgetTokens: number): PageText[][] {
  const groups: PageText[][] = [];
  let current: PageText[] = [];
  let used = 0;
  for (const chunk of chunkPages(pages.filter((p) => p.text.trim()))) {
    const cost = estimateTokens(chunk.text) + 8;
    if (used + cost > budgetTokens && current.length) {
      groups.push(current);
      current = [];
      used = 0;
    }
    current.push(chunk);
    used += cost;
  }
  if (current.length) groups.push(current);
  return groups;
}
