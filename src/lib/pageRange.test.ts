import { describe, expect, it } from "vitest";
import { formatPageRange, parsePageRange } from "./pageRange";

describe("parsePageRange", () => {
  it("parses single pages and ranges", () => {
    expect(parsePageRange("1-3, 5, 8-9", 10)).toEqual([1, 2, 3, 5, 8, 9]);
  });

  it("sorts and removes duplicates", () => {
    expect(parsePageRange("5, 1-3, 2", 10)).toEqual([1, 2, 3, 5]);
  });

  it("clamps to the page count", () => {
    expect(parsePageRange("0, 4-99", 6)).toEqual([4, 5, 6]);
  });

  it("ignores incomplete or invalid parts while typing", () => {
    expect(parsePageRange("2, 4-", 10)).toEqual([2]);
    expect(parsePageRange("-3, x, 9-2, ,", 10)).toEqual([]);
  });

  it("allows spaces around the dash", () => {
    expect(parsePageRange("2 - 4", 10)).toEqual([2, 3, 4]);
  });
});

describe("formatPageRange", () => {
  it("collapses runs", () => {
    expect(formatPageRange([1, 2, 3, 5, 8, 9])).toBe("1-3, 5, 8-9");
  });

  it("handles unsorted input and empty input", () => {
    expect(formatPageRange([3, 1, 2])).toBe("1-3");
    expect(formatPageRange([])).toBe("");
  });

  it("round-trips with parsePageRange", () => {
    const text = "1, 3-6, 10";
    expect(formatPageRange(parsePageRange(text, 12))).toBe(text);
  });
});
