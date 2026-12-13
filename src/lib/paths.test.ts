import { describe, expect, it } from "vitest";
import { baseName, fileName, folderOf, joinPath, safeFileName, withPdfExtension } from "./paths";

describe("paths", () => {
  it("splits Windows and Unix paths", () => {
    expect(fileName("C:\\Docs\\Résumé.pdf")).toBe("Résumé.pdf");
    expect(fileName("/home/me/a.pdf")).toBe("a.pdf");
    expect(folderOf("C:\\Docs\\a.pdf")).toBe("C:\\Docs");
    expect(folderOf("/home/me/a.pdf")).toBe("/home/me");
    expect(folderOf("a.pdf")).toBe("");
  });

  it("joins with the folder's separator", () => {
    expect(joinPath("C:\\Docs", "a.pdf")).toBe("C:\\Docs\\a.pdf");
    expect(joinPath("C:", "a.pdf")).toBe("C:\\a.pdf");
    expect(joinPath("C:\\", "a.pdf")).toBe("C:\\a.pdf");
    expect(joinPath("/home/me", "a.pdf")).toBe("/home/me/a.pdf");
  });

  it("handles names", () => {
    expect(withPdfExtension("a")).toBe("a.pdf");
    expect(withPdfExtension("a.PDF")).toBe("a.PDF");
    expect(baseName("Report.final.pdf")).toBe("Report.final");
    expect(safeFileName('a/b:c*"d"?')).toBe("a_b_c__d__");
    expect(safeFileName("   ")).toBe("document");
  });
});
