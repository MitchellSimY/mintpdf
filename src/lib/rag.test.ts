import { describe, expect, it } from "vitest";
import {
  bm25,
  buildContext,
  chunkPages,
  estimateTokens,
  exceedsBudget,
  formatChunks,
  groupForSummary,
  tokenize,
} from "./rag";

const filler = (n: number, word = "lorem") => Array.from({ length: n }, (_, i) => `${word}${i % 7}`).join(" ") + ".";

describe("estimateTokens", () => {
  it("is conservative for Latin text and counts CJK per character", () => {
    expect(estimateTokens("a".repeat(320))).toBe(100);
    expect(estimateTokens("日本語のテキスト")).toBe(8);
  });
});

describe("chunkPages", () => {
  it("keeps short pages whole and splits long ones at sentence breaks", () => {
    const long = Array.from({ length: 60 }, (_, i) => `Sentence number ${i} is here.`).join(" ");
    const chunks = chunkPages([
      { page: 1, text: "Short page." },
      { page: 2, text: long },
    ]);
    expect(chunks[0]).toMatchObject({ page: 1, text: "Short page." });
    expect(chunks.slice(1).every((c) => c.page === 2 && c.text.length <= 1600)).toBe(true);
    expect(chunks.slice(1).every((c) => c.text.endsWith("."))).toBe(true);
    expect(
      chunks
        .slice(1)
        .map((c) => c.text)
        .join(" "),
    ).toBe(long);
  });

  it("drops empty pages", () => {
    expect(chunkPages([{ page: 1, text: "   " }])).toEqual([]);
  });
});

describe("bm25", () => {
  it("ranks the chunk about the query highest", () => {
    const chunks = chunkPages([
      { page: 1, text: "The tenant pays rent monthly." },
      { page: 2, text: "The termination clause allows ending the lease with 60 days notice." },
      { page: 3, text: "Pets are not allowed." },
    ]);
    const scores = bm25("How can the lease be terminated? termination notice", chunks);
    expect(scores.indexOf(Math.max(...scores))).toBe(1);
  });

  it("ignores stopwords and case", () => {
    expect(tokenize("What is THE Deadline in this PDF?")).toEqual(["deadline"]);
  });
});

describe("buildContext", () => {
  const pages = [
    { page: 1, text: "Service agreement between Acme and Globex." },
    { page: 2, text: filler(400) },
    { page: 3, text: "Payment is due within 30 days of the invoice date." },
    { page: 4, text: filler(400, "ipsum") },
  ];

  it("sends the whole document when it fits", () => {
    const ctx = buildContext(pages, "anything", 100_000);
    expect(ctx.partial).toBe(false);
    expect(ctx.pages).toEqual([1, 2, 3, 4]);
    expect(ctx.text.startsWith("[Page 1]\nService agreement")).toBe(true);
  });

  it("picks the relevant passage and the opening when it doesn't fit", () => {
    const ctx = buildContext(pages, "When is payment due after the invoice?", 120);
    expect(ctx.partial).toBe(true);
    expect(ctx.pages).toEqual([1, 3]);
    expect(ctx.text).toContain("Payment is due within 30 days");
    expect(estimateTokens(ctx.text)).toBeLessThanOrEqual(140);
  });
});

describe("formatChunks", () => {
  it("marks pages once and separates chunks of the same page", () => {
    expect(
      formatChunks([
        { page: 2, text: "a" },
        { page: 2, text: "b" },
        { page: 5, text: "c" },
      ]),
    ).toBe("[Page 2]\na\n…\nb\n\n[Page 5]\nc");
  });
});

describe("groupForSummary", () => {
  it("makes consecutive groups within the budget", () => {
    const pages = Array.from({ length: 6 }, (_, i) => ({ page: i + 1, text: filler(150) }));
    const groups = groupForSummary(pages, 700);
    expect(groups.length).toBeGreaterThan(1);
    expect(groups.flat().map((c) => c.page)).toEqual([1, 2, 3, 4, 5, 6]);
  });
});

describe("exceedsBudget", () => {
  it("is true only when the document's text doesn't fit the budget", () => {
    const pages = [
      { page: 1, text: filler(200) },
      { page: 2, text: "   " },
    ];
    const tokens = estimateTokens(formatChunks([pages[0]]));
    expect(exceedsBudget(pages, tokens)).toBe(false);
    expect(exceedsBudget(pages, tokens - 1)).toBe(true);
  });
});
