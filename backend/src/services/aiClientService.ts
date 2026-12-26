import type {
  AnswerEvaluation,
  InterviewQuestionSet,
  MessageRole,
  PromptRegistryStatus,
} from "#types/domain";
import { HttpError } from "#utils/httpError";

export interface StreamContextChunk {
  file_name: string;
  section: string;
  text: string;
  score: number;
}

export interface StreamChatParams {
  messages: Array<{ role: MessageRole; content: string }>;
  temperature: number;
  signal?: AbortSignal;
  ragEnabled?: boolean;
  contextChunks?: StreamContextChunk[];
  ragLowConfidence?: boolean;
}

export interface StructuredPromptMeta {
  model?: string;
  temperature?: number;
  promptKey?: string;
  promptVersion?: string;
  promptSource?: "remote" | "local";
  fallbackUsed?: boolean;
}

export interface IngestedDocumentResponse {
  fileName: string;
  sectionCount: number;
  embeddingModel: string;
  dimensions: number;
  chunks: Array<{
    chunkIndex: number;
    section: string;
    text: string;
    embedding: number[];
  }>;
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
  ingestDocument(params: {
    buffer: Buffer;
    fileName: string;
    mimeType: string;
  }): Promise<IngestedDocumentResponse>;
  embedQuery(text: string): Promise<{ embedding: number[]; model: string; dimensions: number }>;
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

  function buildHeaders(includeJson = true): Record<string, string> {
    return {
      ...(includeJson ? { "Content-Type": "application/json" } : {}),
      "X-Internal-Key": deps.internalApiKey,
    };
  }

  async function requestJson<T>(path: string, init: RequestInit, includeJson = true): Promise<T> {
    let response: globalThis.Response;
    try {
      response = await fetchImpl(`${deps.baseUrl}${path}`, {
        ...init,
        headers: buildHeaders(includeJson),
        signal: AbortSignal.timeout(deps.timeoutMs),
      });
    } catch (err) {
      if (err instanceof Error && err.name === "TimeoutError") {
        throw new HttpError(504, "AI service timed out (it may be waking up)", "ai_timeout");
      }
      throw new HttpError(502, "Unable to reach AI service", "ai_unreachable");
    }

    if (!response.ok) {
      const status = response.status === 429 ? 429 : response.status === 400 ? 400 : 502;
      throw new HttpError(status, await parseErrorDetail(response), "ai_error");
    }
    return (await response.json()) as T;
  }

  return {
    async streamChat({ messages, temperature, signal, ragEnabled, contextChunks, ragLowConfidence }) {
      const timeoutSignal = AbortSignal.timeout(deps.timeoutMs);
      const combinedSignal = signal
        ? AbortSignal.any([signal, timeoutSignal])
        : timeoutSignal;

      let response: globalThis.Response;
      try {
        response = await fetchImpl(`${deps.baseUrl}/v1/chat/stream`, {
          method: "POST",
          headers: buildHeaders(),
          body: JSON.stringify({
            messages,
            temperature,
            rag_enabled: Boolean(ragEnabled),
            context_chunks: contextChunks ?? [],
            rag_low_confidence: Boolean(ragLowConfidence),
          }),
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

    ingestDocument({ buffer, fileName, mimeType }) {
      const form = new FormData();
      const bytes = new Uint8Array(buffer);
      form.append("file", new Blob([bytes], { type: mimeType }), fileName);
      return requestJson<IngestedDocumentResponse>(
        "/v1/documents/ingest",
        { method: "POST", body: form },
        false
      );
    },

    embedQuery(text) {
      return requestJson<{ embedding: number[]; model: string; dimensions: number }>(
        "/v1/embeddings/query",
        { method: "POST", body: JSON.stringify({ text }) }
      );
    },
  };
}
