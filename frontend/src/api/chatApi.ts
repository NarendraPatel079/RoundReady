import { ApiError, apiRequest } from "@/api/client";
import { API_BASE_URL } from "@/config";
import type {
  ChatRecord,
  Citation,
  MessageMeta,
  MessageRecord,
  UsageSummary,
} from "@/types/chat";
import { parseSseChunk } from "@/utils/parseSseChunk";

export interface ListChatsResponse {
  chats: ChatRecord[];
  usage: UsageSummary;
}

export interface GetChatResponse {
  chat: ChatRecord;
  messages: MessageRecord[];
}

export interface CoachingResponse {
  userMessage: MessageRecord;
  assistantMessage: MessageRecord;
  updatedTitle?: string | null;
  usage: UsageSummary;
}

export interface StreamHandlers {
  onStart?: (data: {
    userMessage: MessageRecord | null;
    updatedTitle: string | null;
    usage: UsageSummary;
    citations?: Citation[];
    grounded?: boolean | null;
  }) => void;
  onDelta?: (text: string) => void;
  onMeta?: (meta: MessageMeta & { citations?: Citation[]; grounded?: boolean }) => void;
  onDone?: (data: { assistantMessage: MessageRecord | null; stopped: boolean }) => void;
  onError?: (message: string) => void;
}

export function listChats(token: string, signal?: AbortSignal) {
  return apiRequest<ListChatsResponse>("/api/chats", { method: "GET", token, signal });
}

export function createChat(token: string, title?: string) {
  return apiRequest<{ chat: ChatRecord }>("/api/chats", {
    method: "POST",
    token,
    body: JSON.stringify(title ? { title } : {}),
  });
}

export function getChat(token: string, chatId: string, signal?: AbortSignal) {
  return apiRequest<GetChatResponse>(`/api/chats/${chatId}`, {
    method: "GET",
    token,
    signal,
  });
}

export function renameChat(token: string, chatId: string, title: string) {
  return apiRequest<{ chat: ChatRecord }>(`/api/chats/${chatId}`, {
    method: "PATCH",
    token,
    body: JSON.stringify({ title }),
  });
}

export function deleteChat(token: string, chatId: string) {
  return apiRequest<{ status: string; chatId: string }>(`/api/chats/${chatId}`, {
    method: "DELETE",
    token,
  });
}

export function generateQuestions(
  token: string,
  chatId: string,
  input: {
    topic: string;
    role: string;
    count: number;
    difficulty: "junior" | "mid" | "senior";
    temperature?: number;
  }
) {
  return apiRequest<CoachingResponse>(`/api/chats/${chatId}/questions`, {
    method: "POST",
    token,
    body: JSON.stringify(input),
  });
}

export function scoreAnswer(
  token: string,
  chatId: string,
  input: { topic: string; question: string; answer: string; temperature?: number }
) {
  return apiRequest<CoachingResponse>(`/api/chats/${chatId}/score`, {
    method: "POST",
    token,
    body: JSON.stringify(input),
  });
}

export function runChatWithTools(
  token: string,
  chatId: string,
  input: { message: string; temperature?: number }
) {
  return apiRequest<CoachingResponse>(`/api/chats/${chatId}/tools`, {
    method: "POST",
    token,
    body: JSON.stringify(input),
  });
}

async function consumeSseResponse(
  path: string,
  token: string,
  body: Record<string, unknown>,
  signal: AbortSignal,
  handlers: StreamHandlers
): Promise<void> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(body),
    signal,
  });

  if (!response.ok) {
    let message = `Request failed (HTTP ${response.status})`;
    try {
      const json = (await response.json()) as { error?: string };
      if (json.error) message = json.error;
    } catch {
      // Keep default HTTP message.
    }
    throw new ApiError(response.status, message);
  }

  const reader = response.body?.getReader();
  if (!reader) {
    throw new Error("Streaming response body is unavailable.");
  }

  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const parsed = parseSseChunk(buffer);
    buffer = parsed.rest;

    for (const evt of parsed.events) {
      if (evt.event === "start") {
        handlers.onStart?.(evt.data as unknown as Parameters<NonNullable<StreamHandlers["onStart"]>>[0]);
      } else if (evt.event === "delta" && typeof evt.data.text === "string") {
        handlers.onDelta?.(evt.data.text);
      } else if (evt.event === "meta") {
        handlers.onMeta?.(evt.data as unknown as MessageMeta);
      } else if (evt.event === "done") {
        handlers.onDone?.(evt.data as unknown as Parameters<NonNullable<StreamHandlers["onDone"]>>[0]);
      } else if (evt.event === "error") {
        handlers.onError?.(String(evt.data.message ?? "Streaming error"));
      }
    }
  }
}

export function streamChatMessage(
  token: string,
  chatId: string,
  input: { content: string; temperature: number },
  signal: AbortSignal,
  handlers: StreamHandlers
) {
  return consumeSseResponse(
    `/api/chats/${chatId}/messages/stream`,
    token,
    input,
    signal,
    handlers
  );
}

export function regenerateLastReply(
  token: string,
  chatId: string,
  input: { temperature: number },
  signal: AbortSignal,
  handlers: StreamHandlers
) {
  return consumeSseResponse(
    `/api/chats/${chatId}/regenerate`,
    token,
    input,
    signal,
    handlers
  );
}
