import { apiRequest } from "@/api/client";
import type { PromptRegistryStatus, PromptStatusItem } from "@/types/chat";

export function fetchPromptStatus(token: string, signal?: AbortSignal) {
  return apiRequest<PromptRegistryStatus>("/api/prompts", {
    method: "GET",
    token,
    signal,
  });
}

export function refreshPromptCache(token: string) {
  return apiRequest<{
    status: string;
    cleared: number;
    prompts: PromptStatusItem[];
  }>("/api/prompts/refresh", {
    method: "POST",
    token,
  });
}
