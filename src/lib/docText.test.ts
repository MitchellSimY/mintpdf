import { describe, expect, it } from "vitest";
import { joinTextItems } from "./docText";

const at = (str: string, x: number, y: number, width: number, hasEOL = false) => ({
  str,
  hasEOL,
  transform: [10, 0, 0, 10, x, y],
  width,
});

describe("joinTextItems", () => {
  it("adds spaces between separate words and newlines between lines", () => {
    expect(joinTextItems([at("Hello", 0, 100, 25), at("world", 30, 100, 25), at("Next", 0, 80, 20)])).toBe(
      "Hello world\nNext",
    );
  });

  it("doesn't split a word drawn in pieces", () => {
    expect(joinTextItems([at("Hel", 0, 100, 15), at("lo", 15, 100, 10)])).toBe("Hello");
  });

  it("respects end-of-line flags and tidies blank lines", () => {
    expect(
      joinTextItems([
        at("One", 0, 100, 15, true),
        at("", 0, 90, 0, true),
        at("", 0, 80, 0, true),
        at("Two", 0, 70, 15),
      ]),
    ).toBe("One\n\nTwo");
  });
});
