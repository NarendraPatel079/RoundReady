import type { Request, Response } from "express";
import type {
  ChatRepository,
  ChunkRepository,
  FileRepository,
  MessageRepository,
  StudyPlanRepository,
  UsageRepository,
  WeakTopicRepository,
} from "#repositories/mongoRepositories";
import type { AiClient, StreamContextChunk } from "#services/aiClientService";
import type {
  AnswerEvaluation,
  Citation,
  InterviewQuestionSet,
  MessageMeta,
  MessageRecord,
} from "#types/domain";
import { deriveChatTitle } from "#utils/deriveChatTitle";
import { getUtcDateKey } from "#utils/getUtcDateKey";
import { HttpError } from "#utils/httpError";

interface ChatControllerDeps {
  chatRepo: ChatRepository;
  messageRepo: MessageRepository;
  usageRepo: UsageRepository;
  fileRepo: FileRepository;
  chunkRepo: ChunkRepository;
  studyPlanRepo: StudyPlanRepository;
  weakTopicRepo: WeakTopicRepository;
  aiClient: AiClient;
  maxMessagesPerDay: number;
  maxContextMessages: number;
  defaultChatTemperature: number;
  defaultScoreTemperature: number;
  ragTopK: number;
  ragMinScore: number;
  vectorIndexName: string;
}

function formatQuestionsMarkdown(data: InterviewQuestionSet): string {
  const items = data.questions
    .map(
      (q) =>
        `### Q${q.id}. ${q.question}\n- **Focus:** ${q.focus_area} · **Level:** ${q.difficulty}\n- **Hint:** ${q.hint}`
    )
    .join("\n\n");
  return `**Interview Questions — ${data.topic}** (${data.role})\n\n${items}`;
}

function formatEvaluationMarkdown(data: AnswerEvaluation): string {
  const strengths = data.strengths.map((s) => `- ${s}`).join("\n");
  const gaps = data.gaps.map((g) => `- ${g}`).join("\n");
  return (
    `**Score: ${data.score}/10** — ${data.verdict}\n\n` +
    `**Strengths**\n${strengths}\n\n` +
    `**Gaps**\n${gaps}\n\n` +
    `**Model Answer**\n${data.model_answer}\n\n` +
    `**Follow-up:** ${data.follow_up_question}`
  );
}

function writeSseEvent(res: Response, event: string, payload: Record<string, unknown>): void {
  if (!res.writableEnded) {
    res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
  }
}

async function consumeDailyQuota(
  usageRepo: UsageRepository,
  userId: string,
  maxMessagesPerDay: number
): Promise<{ dateKey: string; usedToday: number }> {
  const dateKey = getUtcDateKey();
  const result = await usageRepo.tryConsume(userId, dateKey, maxMessagesPerDay);
  if (!result.allowed) {
    throw new HttpError(
      429,
      `Daily limit of ${maxMessagesPerDay} messages reached. Try again tomorrow (UTC).`,
      "daily_limit_reached"
    );
  }
  return { dateKey, usedToday: result.count };
}

function toContextMessages(history: MessageRecord[]) {
  return history.map((m) => ({ role: m.role, content: m.content }));
}

export function createChatController(deps: ChatControllerDeps) {
  async function requireOwnedChat(req: Request) {
    const userId = req.user?.id;
    if (!userId) {
      throw new HttpError(401, "Authentication required", "unauthorized");
    }
    const chatId = String(req.params.chatId ?? "");
    const chat = await deps.chatRepo.findByIdForUser(chatId, userId);
    if (!chat) {
      throw new HttpError(404, "Chat not found", "chat_not_found");
    }
    return { userId, chat };
  }

  async function relayStreamAndSave(params: {
    req: Request;
    res: Response;
    userId: string;
    chatId: string;
    temperature: number;
    dateKey: string;
    usedToday: number;
    userMessage?: MessageRecord;
    updatedTitle?: string;
  }): Promise<void> {
    const { req, res, userId, chatId, temperature, dateKey, usedToday } = params;
    const history = await deps.messageRepo.listRecentForContext(
      chatId,
      userId,
      deps.maxContextMessages
    );

    let ragEnabled = false;
    let ragLowConfidence = false;
    let contextChunks: StreamContextChunk[] = [];
    let citations: Citation[] = [];

    const attachedFiles = await deps.fileRepo.listByChatForUser(chatId, userId);
    const latestUserText =
      [...history].reverse().find((m) => m.role === "user")?.content ?? "";

    if (attachedFiles.length > 0 && latestUserText) {
      ragEnabled = true;
      try {
        const embedded = await deps.aiClient.embedQuery(latestUserText);
        const matches = await deps.chunkRepo.searchSimilarForUser({
          userId,
          chatId,
          queryEmbedding: embedded.embedding,
          topK: deps.ragTopK,
          vectorIndexName: deps.vectorIndexName,
        });
        const relevant = matches.filter((m) => m.score >= deps.ragMinScore);
        if (relevant.length === 0) {
          ragLowConfidence = true;
        } else {
          contextChunks = relevant.map((m) => ({
            file_name: m.fileName,
            section: m.section,
            text: m.text,
            score: Number(m.score.toFixed(4)),
          }));
          citations = relevant.map((m) => ({
            fileId: m.fileId,
            fileName: m.fileName,
            section: m.section,
            snippet: m.text.length > 240 ? `${m.text.slice(0, 237)}…` : m.text,
            score: Number(m.score.toFixed(4)),
          }));
        }
      } catch (err) {
        await deps.usageRepo.refund(userId, dateKey);
        throw err;
      }
    }

    const abortController = new AbortController();
    req.on("close", () => {
      if (!res.writableEnded) {
        abortController.abort();
      }
    });

    let upstream: globalThis.Response;
    try {
      upstream = await deps.aiClient.streamChat({
        messages: toContextMessages(history),
        temperature,
        signal: abortController.signal,
        ragEnabled,
        contextChunks,
        ragLowConfidence,
      });
    } catch (err) {
      await deps.usageRepo.refund(userId, dateKey);
      throw err;
    }

    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders?.();

    const grounded = ragEnabled ? !ragLowConfidence && citations.length > 0 : undefined;

    writeSseEvent(res, "start", {
      userMessage: params.userMessage ?? null,
      updatedTitle: params.updatedTitle ?? null,
      usage: { usedToday, limitPerDay: deps.maxMessagesPerDay, dateKey },
      citations,
      grounded: grounded ?? null,
    });

    const reader = upstream.body?.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let fullText = "";
    let meta: MessageMeta | undefined;
    let streamError: string | null = null;
    let stopped = false;

    const processBlock = (block: string) => {
      let eventName = "message";
      let dataLine = "";
      for (const line of block.split(/\r?\n/)) {
        if (line.startsWith("event:")) {
          eventName = line.slice(6).trim();
        } else if (line.startsWith("data:")) {
          dataLine += line.slice(5).trim();
        }
      }
      if (!dataLine) return;
      try {
        const payload = JSON.parse(dataLine) as Record<string, unknown>;
        if (eventName === "delta" && typeof payload.text === "string") {
          fullText += payload.text;
          writeSseEvent(res, "delta", payload);
        } else if (eventName === "meta") {
          meta = {
            model: String(payload.model ?? "unknown"),
            temperature: Number(payload.temperature ?? temperature),
            inputTokens: Number(payload.inputTokens ?? 0),
            outputTokens: Number(payload.outputTokens ?? 0),
            estimated: Boolean(payload.estimated),
            promptKey: typeof payload.promptKey === "string" ? payload.promptKey : undefined,
            promptVersion: typeof payload.promptVersion === "string" ? payload.promptVersion : undefined,
            promptSource:
              payload.promptSource === "remote" || payload.promptSource === "local"
                ? payload.promptSource
                : undefined,
            fallbackUsed:
              typeof payload.fallbackUsed === "boolean" ? payload.fallbackUsed : undefined,
            grounded: typeof payload.grounded === "boolean" ? payload.grounded : grounded,
          };
          writeSseEvent(res, "meta", {
            ...payload,
            citations,
            ...(grounded !== undefined ? { grounded } : {}),
          });
        } else if (eventName === "error") {
          streamError = String(payload.message ?? "AI streaming error");
          writeSseEvent(res, "error", payload);
        }
      } catch {
        // Ignore malformed SSE fragments safely.
      }
    };

    try {
      if (reader) {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const parts = buffer.split(/\r?\n\r?\n/);
          buffer = parts.pop() ?? "";
          for (const part of parts) {
            processBlock(part);
          }
        }
        if (buffer.trim()) {
          processBlock(buffer);
        }
      }
    } catch {
      if (abortController.signal.aborted) {
        stopped = true;
      } else {
        streamError = "Stream interrupted";
        writeSseEvent(res, "error", { code: "stream_error", message: streamError });
      }
    }

    if (fullText.trim()) {
      const savedAssistant = await deps.messageRepo.create({
        chatId,
        userId,
        role: "assistant",
        kind: "text",
        content: fullText.trimEnd(),
        meta: meta ? { ...meta, stopped } : undefined,
        citations: citations.length > 0 ? citations : undefined,
        grounded,
      });
      await deps.chatRepo.touch(chatId, userId);
      writeSseEvent(res, "done", { assistantMessage: savedAssistant, stopped });
    } else {
      if (streamError) {
        await deps.usageRepo.refund(userId, dateKey);
      }
      writeSseEvent(res, "done", { assistantMessage: null, stopped });
    }

    if (!res.writableEnded) {
      res.end();
    }
  }

  return {
    async listChats(req: Request, res: Response): Promise<void> {
      const userId = req.user!.id;
      const dateKey = getUtcDateKey();
      const [chats, usedToday] = await Promise.all([
        deps.chatRepo.listByUser(userId),
        deps.usageRepo.getCount(userId, dateKey),
      ]);
      res.json({
        chats,
        usage: { usedToday, limitPerDay: deps.maxMessagesPerDay, dateKey },
      });
    },

    async createChat(req: Request, res: Response): Promise<void> {
      const userId = req.user!.id;
      const title = (req.body as { title?: string }).title ?? "New chat";
      const chat = await deps.chatRepo.create(userId, title);
      res.status(201).json({ chat });
    },

    async getChat(req: Request, res: Response): Promise<void> {
      const { userId, chat } = await requireOwnedChat(req);
      const messages = await deps.messageRepo.listByChatForUser(chat.id, userId);
      res.json({ chat, messages });
    },

    async renameChat(req: Request, res: Response): Promise<void> {
      const { userId, chat } = await requireOwnedChat(req);
      const updated = await deps.chatRepo.renameForUser(chat.id, userId, req.body.title);
      res.json({ chat: updated });
    },

    async deleteChat(req: Request, res: Response): Promise<void> {
      const { userId, chat } = await requireOwnedChat(req);
      await Promise.all([
        deps.chunkRepo.deleteByChatForUser(chat.id, userId),
        deps.fileRepo.deleteAllByChatForUser(chat.id, userId),
        deps.messageRepo.deleteAllByChatForUser(chat.id, userId),
      ]);
      await deps.chatRepo.deleteForUser(chat.id, userId);
      res.json({ status: "deleted", chatId: chat.id });
    },

    async streamMessage(req: Request, res: Response): Promise<void> {
      const { userId, chat } = await requireOwnedChat(req);
      const { content, temperature } = req.body as { content: string; temperature?: number };
      const { dateKey, usedToday } = await consumeDailyQuota(
        deps.usageRepo,
        userId,
        deps.maxMessagesPerDay
      );

      let updatedTitle: string | undefined;
      if (chat.title === "New chat") {
        updatedTitle = deriveChatTitle(content);
        await deps.chatRepo.renameForUser(chat.id, userId, updatedTitle);
      }

      const userMessage = await deps.messageRepo.create({
        chatId: chat.id,
        userId,
        role: "user",
        kind: "text",
        content,
      });

      await relayStreamAndSave({
        req,
        res,
        userId,
        chatId: chat.id,
        temperature: temperature ?? deps.defaultChatTemperature,
        dateKey,
        usedToday,
        userMessage,
        updatedTitle,
      });
    },

    async regenerate(req: Request, res: Response): Promise<void> {
      const { userId, chat } = await requireOwnedChat(req);
      const { temperature } = req.body as { temperature?: number };
      const { dateKey, usedToday } = await consumeDailyQuota(
        deps.usageRepo,
        userId,
        deps.maxMessagesPerDay
      );

      await deps.messageRepo.deleteLastAssistantMessage(chat.id, userId);
      await relayStreamAndSave({
        req,
        res,
        userId,
        chatId: chat.id,
        temperature: temperature ?? deps.defaultChatTemperature,
        dateKey,
        usedToday,
      });
    },

    async generateQuestions(req: Request, res: Response): Promise<void> {
      const { userId, chat } = await requireOwnedChat(req);
      const input = req.body as {
        topic: string;
        role: string;
        count: number;
        difficulty: "junior" | "mid" | "senior";
        temperature?: number;
      };
      const { dateKey, usedToday } = await consumeDailyQuota(
        deps.usageRepo,
        userId,
        deps.maxMessagesPerDay
      );

      const temperature = input.temperature ?? deps.defaultScoreTemperature;
      let questionSet: InterviewQuestionSet & { meta?: Partial<MessageMeta> };
      try {
        questionSet = await deps.aiClient.generateQuestions({
          topic: input.topic,
          role: input.role,
          count: input.count,
          difficulty: input.difficulty,
          temperature,
        });
      } catch (err) {
        await deps.usageRepo.refund(userId, dateKey);
        throw err;
      }

      const { meta: aiMeta, ...cleanQuestionSet } = questionSet;
      const userPrompt = `Generate ${input.count} ${input.difficulty} interview questions on **${input.topic}** (${input.role}).`;
      let updatedTitle: string | undefined;
      if (chat.title === "New chat") {
        updatedTitle = deriveChatTitle(`Questions: ${input.topic}`);
        await deps.chatRepo.renameForUser(chat.id, userId, updatedTitle);
      }

      const userMessage = await deps.messageRepo.create({
        chatId: chat.id,
        userId,
        role: "user",
        kind: "text",
        content: userPrompt,
      });
      const assistantMessage = await deps.messageRepo.create({
        chatId: chat.id,
        userId,
        role: "assistant",
        kind: "questions",
        content: formatQuestionsMarkdown(cleanQuestionSet),
        structuredData: cleanQuestionSet,
        meta: {
          model: aiMeta?.model ?? "structured",
          temperature,
          inputTokens: 0,
          outputTokens: 0,
          promptKey: aiMeta?.promptKey,
          promptVersion: aiMeta?.promptVersion,
          promptSource: aiMeta?.promptSource,
          fallbackUsed: aiMeta?.fallbackUsed,
        },
      });
      await deps.chatRepo.touch(chat.id, userId);

      res.json({
        userMessage,
        assistantMessage,
        updatedTitle: updatedTitle ?? null,
        usage: { usedToday, limitPerDay: deps.maxMessagesPerDay, dateKey },
      });
    },

    async scoreAnswer(req: Request, res: Response): Promise<void> {
      const { userId, chat } = await requireOwnedChat(req);
      const input = req.body as {
        topic: string;
        question: string;
        answer: string;
        temperature?: number;
      };
      const { dateKey, usedToday } = await consumeDailyQuota(
        deps.usageRepo,
        userId,
        deps.maxMessagesPerDay
      );

      const temperature = input.temperature ?? deps.defaultScoreTemperature;
      let evaluation: AnswerEvaluation & { meta?: Partial<MessageMeta> };
      try {
        evaluation = await deps.aiClient.scoreAnswer({
          topic: input.topic,
          question: input.question,
          answer: input.answer,
          temperature,
        });
      } catch (err) {
        await deps.usageRepo.refund(userId, dateKey);
        throw err;
      }

      const { meta: aiMeta, ...cleanEvaluation } = evaluation;
      const userPrompt = `**Score my answer (${input.topic})**\n- **Question:** ${input.question}\n- **My answer:** ${input.answer}`;
      const userMessage = await deps.messageRepo.create({
        chatId: chat.id,
        userId,
        role: "user",
        kind: "text",
        content: userPrompt,
      });
      const assistantMessage = await deps.messageRepo.create({
        chatId: chat.id,
        userId,
        role: "assistant",
        kind: "evaluation",
        content: formatEvaluationMarkdown(cleanEvaluation),
        structuredData: cleanEvaluation,
        meta: {
          model: aiMeta?.model ?? "structured",
          temperature,
          inputTokens: 0,
          outputTokens: 0,
          promptKey: aiMeta?.promptKey,
          promptVersion: aiMeta?.promptVersion,
          promptSource: aiMeta?.promptSource,
          fallbackUsed: aiMeta?.fallbackUsed,
        },
      });
      await deps.chatRepo.touch(chat.id, userId);

      // Remember weak topics (<= 6/10) so the LangGraph revision agent can pre-fill them later.
      let recordedWeakTopic: string | null = null;
      if (cleanEvaluation.score <= 6) {
        await deps.weakTopicRepo.recordWeakTopic(userId, input.topic, cleanEvaluation.score);
        recordedWeakTopic = input.topic;
      }

      res.json({
        userMessage,
        assistantMessage,
        recordedWeakTopic,
        usage: { usedToday, limitPerDay: deps.maxMessagesPerDay, dateKey },
      });
    },

    async startAgentPlan(req: Request, res: Response): Promise<void> {
      const { userId, chat } = await requireOwnedChat(req);
      const input = req.body as {
        weakTopics: string[];
        hoursPerWeek: number;
        weeks: number;
      };
      const remembered = await deps.weakTopicRepo.listByUser(userId);
      const mergedMap = new Map<string, string>();
      for (const topic of [...input.weakTopics, ...remembered.map((r) => r.topic)]) {
        const clean = topic.trim();
        if (clean && !mergedMap.has(clean.toLowerCase())) {
          mergedMap.set(clean.toLowerCase(), clean);
        }
      }
      const mergedTopics = [...mergedMap.values()].slice(0, 10);

      const planResult = await deps.aiClient.startAgentPlan({
        userId,
        weakTopics: mergedTopics,
        hoursPerWeek: input.hoursPerWeek,
        weeks: input.weeks,
      });

      const userPrompt = `Draft a revision plan for **${mergedTopics.join(", ")}** (${input.hoursPerWeek} hrs/week for ${input.weeks} week(s)).`;
      let updatedTitle: string | undefined;
      if (chat.title === "New chat") {
        updatedTitle = deriveChatTitle(`Revision plan: ${mergedTopics[0] ?? "Interview"}`);
        await deps.chatRepo.renameForUser(chat.id, userId, updatedTitle);
      }

      const userMessage = await deps.messageRepo.create({
        chatId: chat.id,
        userId,
        role: "user",
        kind: "text",
        content: userPrompt,
      });
      // Do NOT save StudyPlan yet — saving is strictly gated on explicit user approval.
      const assistantMessage = await deps.messageRepo.create({
        chatId: chat.id,
        userId,
        role: "assistant",
        kind: "plan_proposal",
        content: planResult.summary,
        structuredData: planResult,
      });
      await deps.chatRepo.touch(chat.id, userId);

      res.json({
        userMessage,
        assistantMessage,
        updatedTitle: updatedTitle ?? null,
      });
    },

    async resumeAgentPlan(req: Request, res: Response): Promise<void> {
      const { userId, chat } = await requireOwnedChat(req);
      const input = req.body as {
        threadId: string;
        messageId?: string;
        decision: "approve" | "reject";
        feedback?: string;
      };

      const resumed = await deps.aiClient.resumeAgentPlan({
        threadId: input.threadId,
        decision: input.decision,
        feedback: input.feedback,
      });

      let savedPlan = null;
      if (resumed.status === "approved" && resumed.draftPlan) {
        savedPlan = await deps.studyPlanRepo.upsertForUser({
          userId,
          weakTopics: resumed.weakTopics,
          hoursPerWeek: resumed.hoursPerWeek,
          weeks: resumed.weeks,
          planData: resumed.draftPlan,
        });
      }

      let updatedMessage = null;
      if (input.messageId) {
        updatedMessage = await deps.messageRepo.updateMessageData(
          input.messageId,
          userId,
          resumed.summary,
          resumed
        );
      }
      await deps.chatRepo.touch(chat.id, userId);

      res.json({
        result: resumed,
        savedPlan,
        assistantMessage: updatedMessage,
      });
    },

    async runToolChat(req: Request, res: Response): Promise<void> {
      const { userId, chat } = await requireOwnedChat(req);
      const input = req.body as {
        message: string;
        temperature?: number;
        maxSteps?: number;
      };
      const { dateKey, usedToday } = await consumeDailyQuota(
        deps.usageRepo,
        userId,
        deps.maxMessagesPerDay
      );

      const temperature = input.temperature ?? deps.defaultScoreTemperature;
      let toolResult: {
        reply: string;
        toolCalls: import("#types/domain").ToolCallTrace[];
        stepsUsed: number;
        meta?: Partial<MessageMeta>;
      };
      try {
        toolResult = await deps.aiClient.runToolChat({
          message: input.message,
          temperature,
          maxSteps: input.maxSteps,
        });
      } catch (err) {
        await deps.usageRepo.refund(userId, dateKey);
        throw err;
      }

      let updatedTitle: string | undefined;
      if (chat.title === "New chat") {
        updatedTitle = deriveChatTitle(input.message);
        await deps.chatRepo.renameForUser(chat.id, userId, updatedTitle);
      }

      const userMessage = await deps.messageRepo.create({
        chatId: chat.id,
        userId,
        role: "user",
        kind: "text",
        content: input.message,
      });
      const assistantMessage = await deps.messageRepo.create({
        chatId: chat.id,
        userId,
        role: "assistant",
        kind: "tools",
        content: toolResult.reply,
        structuredData: {
          toolCalls: toolResult.toolCalls,
          stepsUsed: toolResult.stepsUsed,
        },
        meta: {
          model: toolResult.meta?.model ?? "tools",
          temperature,
          inputTokens: 0,
          outputTokens: 0,
          promptKey: toolResult.meta?.promptKey,
          promptVersion: toolResult.meta?.promptVersion,
          promptSource: toolResult.meta?.promptSource,
          fallbackUsed: toolResult.meta?.fallbackUsed,
        },
      });
      await deps.chatRepo.touch(chat.id, userId);

      res.json({
        userMessage,
        assistantMessage,
        updatedTitle: updatedTitle ?? null,
        usage: { usedToday, limitPerDay: deps.maxMessagesPerDay, dateKey },
      });
    },
  };
}
