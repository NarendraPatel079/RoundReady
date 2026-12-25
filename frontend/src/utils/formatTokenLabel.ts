import type { MessageMeta } from "@/types/chat";

export function formatTokenLabel(meta: MessageMeta): string {
  const parts: string[] = [];
  if (meta.inputTokens > 0 || meta.outputTokens > 0) {
    const prefix = meta.estimated ? "~" : "";
    parts.push(`${prefix}${meta.inputTokens + meta.outputTokens} tok`);
  }
  parts.push(`temp ${meta.temperature.toFixed(1)}`);
  if (meta.stopped) {
    parts.push("stopped");
  }
  return parts.join(" · ");
}
