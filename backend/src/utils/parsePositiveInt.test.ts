import { describe, expect, it } from "vitest";
import { parsePositiveInt } from "#utils/parsePositiveInt";

describe("parsePositiveInt", () => {
  it("returns parsed integer when value is positive", () => {
    expect(parsePositiveInt("8101", 3000)).toBe(8101);
  });

  it("returns fallback for missing, zero, negative, or non-numeric values", () => {
    expect(parsePositiveInt(undefined, 8101)).toBe(8101);
    expect(parsePositiveInt("0", 8101)).toBe(8101);
    expect(parsePositiveInt("-5", 8101)).toBe(8101);
    expect(parsePositiveInt("abc", 8101)).toBe(8101);
  });
});
