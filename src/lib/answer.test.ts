import { describe, expect, it } from "vitest";
import { pageRuns, parseAnswer, parseInline, parsePageList } from "./answer";

describe("parsePageList", () => {
  it("expands ranges and lists", () => {
    expect(parsePageList("4-6, 9")).toEqual([4, 5, 6, 9]);
    expect(parsePageList("2 and 3")).toEqual([2, 3]);
    expect(parsePageList("3–4")).toEqual([3, 4]);
  });
});

describe("parseInline", () => {
  it("finds citations in the forms models write", () => {
    const cites = (s: string) =>
      parseInline(s)
        .filter((p) => p.type === "cite")
        .map((p) => (p as { pages: number[] }).pages);
    expect(cites("Due in 30 days [p. 3].")).toEqual([[3]]);
    expect(cites("See [pp. 4-5] and [7].")).toEqual([[4, 5], [7]]);
    expect(cites("As stated (p. 2), and [Page 9, 10].")).toEqual([[2], [9, 10]]);
  });

  it("leaves non-page brackets and out-of-range pages as text", () => {
    expect(parseInline("an array [a] and (2)")).toEqual([{ type: "text", value: "an array [a] and (2)" }]);
    expect(parseInline("see [p. 99]", 10)).toEqual([{ type: "text", value: "see [p. 99]" }]);
  });

  it("parses emphasis and code", () => {
    expect(parseInline("**Net 30** terms, *signed*, `ID-7` [p. 1]")).toEqual([
      { type: "bold", value: "Net 30" },
      { type: "text", value: " terms, " },
      { type: "italic", value: "signed" },
      { type: "text", value: ", " },
      { type: "code", value: "ID-7" },
      { type: "text", value: " " },
      { type: "cite", value: "[p. 1]", pages: [1] },
    ]);
  });
});

describe("parseAnswer", () => {
  it("builds headings, paragraphs and lists", () => {
    const blocks = parseAnswer(
      "## Summary\nThis is a lease\nfor an office.\n\n- Rent [p. 2]\n- Term\n1. First\n2. Second",
    );
    expect(blocks.map((b) => b.type)).toEqual(["heading", "paragraph", "list", "list"]);
    expect(blocks[1]).toEqual({
      type: "paragraph",
      inline: [{ type: "text", value: "This is a lease for an office." }],
    });
    expect(blocks[2]).toMatchObject({ type: "list", ordered: false });
    expect((blocks[3] as { items: unknown[] }).items).toHaveLength(2);
  });

  it("never produces HTML", () => {
    const blocks = parseAnswer("<img src=x onerror=alert(1)>");
    expect(blocks).toEqual([{ type: "paragraph", inline: [{ type: "text", value: "<img src=x onerror=alert(1)>" }] }]);
  });
});

describe("pageRuns", () => {
  it("collapses consecutive pages", () => {
    expect(pageRuns([3, 1, 2, 7, 9, 10])).toEqual([
      { from: 1, to: 3 },
      { from: 7, to: 7 },
      { from: 9, to: 10 },
    ]);
  });
});
