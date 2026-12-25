import { describe, expect, it } from "vitest";
import { normalizeBaseUrl } from "@/utils/normalizeBaseUrl";

describe("normalizeBaseUrl", () => {
  it("trims whitespace and trailing slashes", () => {
    expect(normalizeBaseUrl("  http://localhost:8101///  ")).toBe(
      "http://localhost:8101"
    );
  });

  it("leaves clean URLs unchanged", () => {
    expect(normalizeBaseUrl("http://localhost:8101")).toBe(
      "http://localhost:8101"
    );
  });
});
