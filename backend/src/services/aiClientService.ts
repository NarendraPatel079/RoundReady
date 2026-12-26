import type {
  AgentPlanData,
  AnswerEvaluation,
  InterviewQuestionSet,
  MessageRole,
  PromptRegistryStatus,
  ToolCallTrace,
  ToolSpec,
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

export interface McpCapabilities {
  transport: string;
  serverName: string;
  protocolVersion: string;
  tools: ToolSpec[];
  resources: Array<{ uri: string; name: string; description: string }>;
  promptCatalog: Record<string, unknown> | null;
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
  listTools(): Promise<{ maxToolSteps: number; tools: ToolSpec[] }>;
  invokeTool(params: { name: string; args: Record<string, unknown> }): Promise<ToolCallTrace>;
  runToolChat(params: {
    message: string;
    temperature: number;
    maxSteps?: number;
  }): Promise<{
    reply: string;
    toolCalls: ToolCallTrace[];
    stepsUsed: number;
    meta?: StructuredPromptMeta;
  }>;
  listMcpTools(): Promise<McpCapabilities>;
  callMcpTool(params: { name: string; args: Record<string, unknown> }): Promise<ToolCallTrace & { transport: string }>;
  startAgentPlan(params: {
    userId: string;
    weakTopics: string[];
    hoursPerWeek: number;
    weeks: number;
  }): Promise<AgentPlanData>;
  resumeAgentPlan(params: {
    threadId: string;
    decision: "approve" | "reject";
    feedback?: string;
  }): Promise<AgentPlanData>;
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
      const status =
        response.status === 429
          ? 429
          : response.status === 404
            ? 404
            : response.status === 400
              ? 400
              : 502;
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

    listTools() {
      return requestJson<{ maxToolSteps: number; tools: ToolSpec[] }>("/v1/tools", {
        method: "GET",
      });
    },

    invokeTool(params) {
      return requestJson<ToolCallTrace>("/v1/tools/invoke", {
        method: "POST",
        body: JSON.stringify(params),
      });
    },

    runToolChat(params) {
      return requestJson<{
        reply: string;
        toolCalls: ToolCallTrace[];
        stepsUsed: number;
        meta?: StructuredPromptMeta;
      }>("/v1/tools/chat", {
        method: "POST",
        body: JSON.stringify({
          message: params.message,
          temperature: params.temperature,
          ...(params.maxSteps ? { max_steps: params.maxSteps } : {}),
        }),
      });
    },

    listMcpTools() {
      return requestJson<McpCapabilities>("/v1/mcp/tools", { method: "GET" });
    },

    callMcpTool(params) {
      return requestJson<ToolCallTrace & { transport: string }>("/v1/mcp/call", {
        method: "POST",
        body: JSON.stringify(params),
      });
    },

    startAgentPlan(params) {
      return requestJson<AgentPlanData>("/v1/agent/plan/start", {
        method: "POST",
        body: JSON.stringify({
          user_id: params.userId,
          weak_topics: params.weakTopics,
          hours_per_week: params.hoursPerWeek,
          weeks: params.weeks,
        }),
      });
    },

    resumeAgentPlan(params) {
      return requestJson<AgentPlanData>("/v1/agent/plan/resume", {
        method: "POST",
        body: JSON.stringify({
          thread_id: params.threadId,
          decision: params.decision,
          ...(params.feedback ? { feedback: params.feedback } : {}),
        }),
      });
    },
  };
}
