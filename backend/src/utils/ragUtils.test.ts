import { describe, expect, it } from "vitest";
import { cosineSimilarity } from "#utils/cosineSimilarity";
import { isAllowedFile } from "#utils/isAllowedFile";

describe("cosineSimilarity", () => {
  it("returns 1 for identical vectors and 0 for orthogonal/mismatched vectors", () => {
    expect(cosineSimilarity([1, 2, 3], [1, 2, 3])).toBeCloseTo(1, 5);
    expect(cosineSimilarity([1, 0], [0, 1])).toBeCloseTo(0, 5);
    expect(cosineSimilarity([1, 0], [1, 0, 0])).toBe(0);
    expect(cosineSimilarity([], [])).toBe(0);
  });
});

describe("isAllowedFile", () => {
  it("accepts pdf, docx, txt, md case-insensitively and rejects others", () => {
    expect(isAllowedFile("notes.PDF")).toBe(true);
    expect(isAllowedFile("resume.docx")).toBe(true);
    expect(isAllowedFile("jd.txt")).toBe(true);
    expect(isAllowedFile("guide.md")).toBe(true);
    expect(isAllowedFile("photo.png")).toBe(false);
    expect(isAllowedFile("script.js")).toBe(false);
    expect(isAllowedFile("noextension")).toBe(false);
  });
});
