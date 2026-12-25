export function deriveChatTitle(firstMessage: string, maxLength = 48): string {
  const cleaned = firstMessage.replace(/\s+/g, " ").trim();
  if (!cleaned) {
    return "New chat";
  }
  if (cleaned.length <= maxLength) {
    return cleaned;
  }
  return `${cleaned.slice(0, maxLength - 1).trimEnd()}…`;
}
