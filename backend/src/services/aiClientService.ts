import type {
  AnswerEvaluation,
  InterviewQuestionSet,
  MessageRole,
} from "#types/domain";
import { HttpError } from "#utils/httpError";

export interface StreamChatParams {
  messages: Array<{ role: MessageRole; content: string }>;
  temperature: number;
  signal?: AbortSignal;
}

export interface AiClient {
  streamChat(params: StreamChatParams): Promise<Response>;
  generateQuestions(params: {
    topic: string;
    role: string;
    count: number;
    difficulty: "junior" | "mid" | "senior";
    temperature: number;
  }): Promise<InterviewQuestionSet>;
  scoreAnswer(params: {
    topic: string;
    question: string;
    answer: string;
    temperature: number;
  }): Promise<AnswerEvaluation>;
}

async function parseErrorDetail(response: Response): Promise<string> {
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

  return {
    async streamChat({ messages, temperature, signal }) {
      const timeoutSignal = AbortSignal.timeout(deps.timeoutMs);
      const combinedSignal = signal
        ? AbortSignal.any([signal, timeoutSignal])
        : timeoutSignal;

      let response: Response;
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

    async generateQuestions(params) {
      let response: Response;
      try {
        response = await fetchImpl(`${deps.baseUrl}/v1/interview/questions`, {
          method: "POST",
          headers: buildHeaders(),
          body: JSON.stringify(params),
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
      return (await response.json()) as InterviewQuestionSet;
    },

    async scoreAnswer(params) {
      let response: Response;
      try {
        response = await fetchImpl(`${deps.baseUrl}/v1/interview/score`, {
          method: "POST",
          headers: buildHeaders(),
          body: JSON.stringify(params),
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
      return (await response.json()) as AnswerEvaluation;
    },
  };
}
