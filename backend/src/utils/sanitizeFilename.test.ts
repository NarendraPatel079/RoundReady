import { describe, expect, it } from "vitest";
import { sanitizeFilename } from "#utils/sanitizeFilename";

describe("sanitizeFilename", () => {
  it("strips path traversal segments and unsafe characters", () => {
    expect(sanitizeFilename("../../etc/passwd")).toBe("passwd");
    expect(sanitizeFilename("..\\..\\notes:final?.pdf")).toBe("notes_final_.pdf");
    expect(sanitizeFilename("my\u0000notes.md")).toBe("mynotes.md");
  });

  it("caps long filenames while preserving extension", () => {
    const long = `${"a".repeat(150)}.pdf`;
    const result = sanitizeFilename(long);
    expect(result.length).toBeLessThanOrEqual(120);
    expect(result.endsWith(".pdf")).toBe(true);
  });

  it("falls back safely when filename is empty or dots only", () => {
    expect(sanitizeFilename("...")).toBe("document.txt");
    expect(sanitizeFilename("   ")).toBe("document.txt");
  });
});
