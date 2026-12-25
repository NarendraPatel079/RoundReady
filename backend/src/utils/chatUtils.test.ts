import { describe, expect, it } from "vitest";
import { deriveChatTitle } from "#utils/deriveChatTitle";
import { getUtcDateKey } from "#utils/getUtcDateKey";

describe("deriveChatTitle", () => {
  it("normalizes whitespace and keeps short titles intact", () => {
    expect(deriveChatTitle("  Explain   React   hooks  ")).toBe("Explain React hooks");
  });

  it("truncates long titles with ellipsis", () => {
    const title = deriveChatTitle("A very long interview question about distributed systems design and consensus");
    expect(title.length).toBeLessThanOrEqual(48);
    expect(title.endsWith("…")).toBe(true);
  });

  it("falls back for blank text", () => {
    expect(deriveChatTitle("   ")).toBe("New chat");
  });
});

describe("getUtcDateKey", () => {
  it("returns YYYY-MM-DD in UTC", () => {
    expect(getUtcDateKey(new Date("2026-12-25T23:59:59.000Z"))).toBe("2026-12-25");
  });
});
