export interface ParsedSseEvent {
  event: string;
  data: Record<string, unknown>;
}

/**
 * Parses complete SSE blocks separated by blank lines and returns any
 * incomplete trailing fragment so streaming chunks split mid-line stay intact.
 */
export function parseSseChunk(
  buffer: string
): { events: ParsedSseEvent[]; rest: string } {
  const blocks = buffer.split(/\r?\n\r?\n/);
  const rest = blocks.pop() ?? "";
  const events: ParsedSseEvent[] = [];

  for (const block of blocks) {
    if (!block.trim()) continue;
    let eventName = "message";
    let dataLine = "";

    for (const line of block.split(/\r?\n/)) {
      if (line.startsWith("event:")) {
        eventName = line.slice(6).trim();
      } else if (line.startsWith("data:")) {
        dataLine += line.slice(5).trim();
      }
    }

    if (!dataLine) continue;
    try {
      const parsed = JSON.parse(dataLine) as Record<string, unknown>;
      events.push({ event: eventName, data: parsed });
    } catch {
      // Ignore malformed fragments safely.
    }
  }

  return { events, rest };
}
