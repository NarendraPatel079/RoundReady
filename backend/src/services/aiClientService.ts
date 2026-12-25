import type {
  AnswerEvaluation,
  InterviewQuestionSet,
  MessageRole,
  PromptRegistryStatus,
} from "#types/domain";
import { HttpError } from "#utils/httpError";

export interface StreamChatParams {
  messages: Array<{ role: MessageRole; content: string }>;
  temperature: number;
  signal?: AbortSignal;
}

export interface StructuredPromptMeta {
  model?: string;
  temperature?: number;
  promptKey?: string;
  promptVersion?: string;
  promptSource?: "remote" | "local";
  fallbackUsed?: boolean;
}

export interface AiClient {
  streamChat(params: StreamChatParams): Promise<globalThis.Response>;
  generateQuestions(params: {
    topic: string;
    role: string;
    count: number;
    difficulty: "junior" | "mid" | "senior";
    temperature: number;
  }): Promise<InterviewQuestionSet & { meta?: StructuredPromptMeta }>;
  scoreAnswer(params: {
    topic: string;
    question: string;
    answer: string;
    temperature: number;
  }): Promise<AnswerEvaluation & { meta?: StructuredPromptMeta }>;
  listPrompts(): Promise<PromptRegistryStatus>;
  refreshPrompts(): Promise<{ status: string; cleared: number; prompts: PromptRegistryStatus["prompts"] }>;
}

async function parseErrorDetail(response: globalThis.Response): Promise<string> {
  try {
    const body = (await response.json()) as { detail?: string; error?: string };
    return body.detail ?? body.error ?? `AI service error (HTTP ${response.status})`;
  } catch {
    return `AI service error (HTTP ${response.status})`;
  }
}

export function createAiClient(deps: {
  baseUrl: string;
  internalApiKey: string;
  timeoutMs: number;
  fetchImpl?: typeof fetch;
}): AiClient {
  const fetchImpl = deps.fetchImpl ?? fetch;

  function buildHeaders(): Record<string, string> {
    return {
      "Content-Type": "application/json",
      "X-Internal-Key": deps.internalApiKey,
    };
  }

  async function requestJson<T>(path: string, init: RequestInit): Promise<T> {
    let response: globalThis.Response;
    try {
      response = await fetchImpl(`${deps.baseUrl}${path}`, {
        ...init,
        headers: buildHeaders(),
        signal: AbortSignal.timeout(deps.timeoutMs),
      });
    } catch (err) {
      if (err instanceof Error && err.name === "TimeoutError") {
        throw new HttpError(504, "AI service timed out (it may be waking up)", "ai_timeout");
      }
      throw new HttpError(502, "Unable to reach AI service", "ai_unreachable");
    }

    if (!response.ok) {
      throw new HttpError(
        response.status === 429 ? 429 : 502,
        await parseErrorDetail(response),
        "ai_error"
      );
    }
    return (await response.json()) as T;
  }

  return {
    async streamChat({ messages, temperature, signal }) {
      const timeoutSignal = AbortSignal.timeout(deps.timeoutMs);
      const combinedSignal = signal
        ? AbortSignal.any([signal, timeoutSignal])
        : timeoutSignal;

      let response: globalThis.Response;
      try {
        response = await fetchImpl(`${deps.baseUrl}/v1/chat/stream`, {
          method: "POST",
          headers: buildHeaders(),
          body: JSON.stringify({ messages, temperature }),
          signal: combinedSignal,
        });
      } catch (err) {
        if (err instanceof Error && err.name === "TimeoutError") {
          throw new HttpError(504, "AI service timed out (it may be waking up)", "ai_timeout");
        }
        throw new HttpError(502, "Unable to reach AI service", "ai_unreachable");
      }

      if (!response.ok) {
        throw new HttpError(
          response.status === 429 ? 429 : 502,
          await parseErrorDetail(response),
          "ai_error"
        );
      }
      return response;
    },

    generateQuestions(params) {
      return requestJson<InterviewQuestionSet & { meta?: StructuredPromptMeta }>(
        "/v1/interview/questions",
        { method: "POST", body: JSON.stringify(params) }
      );
    },

    scoreAnswer(params) {
      return requestJson<AnswerEvaluation & { meta?: StructuredPromptMeta }>(
        "/v1/interview/score",
        { method: "POST", body: JSON.stringify(params) }
      );
    },

    listPrompts() {
      return requestJson<PromptRegistryStatus>("/v1/prompts", { method: "GET" });
    },

    refreshPrompts() {
      return requestJson<{ status: string; cleared: number; prompts: PromptRegistryStatus["prompts"] }>(
        "/v1/prompts/refresh",
        { method: "POST" }
      );
    },
  };
}
