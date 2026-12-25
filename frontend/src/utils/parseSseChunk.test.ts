import { describe, expect, it } from "vitest";
import { parseSseChunk } from "@/utils/parseSseChunk";

describe("parseSseChunk", () => {
  it("extracts complete events and keeps trailing incomplete fragment", () => {
    const raw =
      'event: delta\ndata: {"text":"Hello "}\n\n' +
      'event: delta\ndata: {"text":"world"}\n\n' +
      'event: meta\ndata: {"inputTokens":1';

    const result = parseSseChunk(raw);

    expect(result.events).toEqual([
      { event: "delta", data: { text: "Hello " } },
      { event: "delta", data: { text: "world" } },
    ]);
    expect(result.rest).toBe('event: meta\ndata: {"inputTokens":1');
  });

  it("ignores malformed JSON payloads without throwing", () => {
    const result = parseSseChunk("event: delta\ndata: {bad-json}\n\n");
    expect(result.events).toEqual([]);
    expect(result.rest).toBe("");
  });
});
