const CONTROL_CHARS_RE = /[\u0000-\u001f\u007f]+/g;
const UNSAFE_CHARS_RE = /[<>:"/\\|?*]+/g;

/**
 * Strips path-traversal segments, control characters, and unsafe filesystem symbols
 * while preserving a readable display filename (max 120 chars).
 */
export function sanitizeFilename(rawName: string): string {
  const withoutControls = rawName.replace(CONTROL_CHARS_RE, "");
  const baseName = withoutControls.split(/[/\\]/).pop() ?? "";
  const cleaned = baseName
    .replace(UNSAFE_CHARS_RE, "_")
    .replace(/\s+/g, " ")
    .replace(/^\.+/, "")
    .trim();

  if (!cleaned) {
    return "document.txt";
  }

  if (cleaned.length <= 120) {
    return cleaned;
  }

  const lastDot = cleaned.lastIndexOf(".");
  if (lastDot > 0 && cleaned.length - lastDot <= 10) {
    const ext = cleaned.slice(lastDot);
    return `${cleaned.slice(0, 120 - ext.length)}${ext}`;
  }
  return cleaned.slice(0, 120);
}
