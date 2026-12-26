import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { createApp } from "#app";
import type { AppConfig } from "#config";
import type {
  ChatRepository,
  ChunkRepository,
  FileRepository,
  MessageRepository,
  UsageRepository,
  UserRepository,
} from "#repositories/mongoRepositories";
import type { AiClient } from "#services/aiClientService";
import type { ChatRecord, ChunkRecord, FileRecord, MessageRecord, StoredUser } from "#types/domain";

const testConfig: AppConfig = {
  port: 8101,
  nodeEnv: "test",
  appName: "RoundReady",
  appVersion: "0.1.0",
  corsOrigin: "http://localhost:8100",
  aiServiceUrl: "http://localhost:8102",
  aiServiceTimeoutMs: 1000,
  internalApiKey: "test-internal-key",
  mongodbUri: "",
  jwtSecret: "test-jwt-secret-that-is-at-least-32-characters-long",
  jwtExpiresIn: "1d",
  maxMessagesPerDay: 2,
  maxContextMessages: 12,
  llmChatTemperature: 0.7,
  llmScoreTemperature: 0.2,
  maxFileSizeMb: 5,
  maxFilesPerUser: 10,
  ragTopK: 5,
  ragMinScore: 0.55,
  vectorIndexName: "vector_index",
  trustProxy: false,
  rateLimitEnabled: false,
};

function createTestHarness() {
  let idCounter = 1;
  const users: StoredUser[] = [];
  const chats: ChatRecord[] = [];
  const messages: MessageRecord[] = [];
  const files: FileRecord[] = [];
  const chunks: ChunkRecord[] = [];
  const usage = new Map<string, number>();

  const userRepo: UserRepository = {
    async findByEmail(email) {
      return users.find((u) => u.email === email) ?? null;
    },
    async findById(id) {
      return users.find((u) => u.id === id) ?? null;
    },
    async create(input) {
      const user: StoredUser = {
        id: `u${idCounter++}`,
        ...input,
        createdAt: new Date().toISOString(),
      };
      users.push(user);
      return user;
    },
  };

  const chatRepo: ChatRepository = {
    async listByUser(userId) {
      return chats.filter((c) => c.userId === userId);
    },
    async findByIdForUser(chatId, userId) {
      return chats.find((c) => c.id === chatId && c.userId === userId) ?? null;
    },
    async create(userId, title) {
      const now = new Date().toISOString();
      const chat: ChatRecord = { id: `c${idCounter++}`, userId, title, createdAt: now, updatedAt: now };
      chats.push(chat);
      return chat;
    },
    async renameForUser(chatId, userId, title) {
      const chat = chats.find((c) => c.id === chatId && c.userId === userId);
      if (!chat) return null;
      chat.title = title;
      return chat;
    },
    async touch(chatId, userId) {
      const chat = chats.find((c) => c.id === chatId && c.userId === userId);
      if (chat) chat.updatedAt = new Date().toISOString();
    },
    async deleteForUser(chatId, userId) {
      const idx = chats.findIndex((c) => c.id === chatId && c.userId === userId);
      if (idx === -1) return false;
      chats.splice(idx, 1);
      return true;
    },
  };

  const messageRepo: MessageRepository = {
    async listByChatForUser(chatId, userId) {
      return messages.filter((m) => m.chatId === chatId && m.userId === userId);
    },
    async listRecentForContext(chatId, userId, limit) {
      return messages
        .filter((m) => m.chatId === chatId && m.userId === userId)
        .slice(-limit);
    },
    async create(input) {
      const msg: MessageRecord = {
        id: `m${idCounter++}`,
        ...input,
        createdAt: new Date().toISOString(),
      };
      messages.push(msg);
      return msg;
    },
    async updateMessageData() {
      return null;
    },
    async deleteLastAssistantMessage(chatId, userId) {
      for (let i = messages.length - 1; i >= 0; i -= 1) {
        if (messages[i].chatId === chatId && messages[i].userId === userId && messages[i].role === "assistant") {
          return messages.splice(i, 1)[0];
        }
      }
      return null;
    },
    async deleteAllByChatForUser(chatId, userId) {
      for (let i = messages.length - 1; i >= 0; i -= 1) {
        if (messages[i].chatId === chatId && messages[i].userId === userId) {
          messages.splice(i, 1);
        }
      }
    },
  };

  const usageRepo: UsageRepository = {
    async getCount(userId, dateKey) {
      return usage.get(`${userId}:${dateKey}`) ?? 0;
    },
    async tryConsume(userId, dateKey, limit) {
      const key = `${userId}:${dateKey}`;
      const current = usage.get(key) ?? 0;
      if (current >= limit) return { allowed: false, count: current };
      usage.set(key, current + 1);
      return { allowed: true, count: current + 1 };
    },
    async refund(userId, dateKey) {
      const key = `${userId}:${dateKey}`;
      const current = usage.get(key) ?? 0;
      if (current > 0) usage.set(key, current - 1);
    },
  };

  const aiClient: AiClient = {
    streamChat: vi.fn(async () => {
      const sse =
        `event: delta\ndata: {"text":"Hello "}\n\n` +
        `event: delta\ndata: {"text":"coach!"}\n\n` +
        `event: meta\ndata: {"model":"mock","temperature":0.7,"inputTokens":12,"outputTokens":2,"promptKey":"roundready-coach","promptVersion":"v1","promptSource":"local","fallbackUsed":false}\n\n` +
        `event: done\ndata: {"status":"complete"}\n\n`;
      return new Response(sse, {
        status: 200,
        headers: { "Content-Type": "text/event-stream" },
      });
    }),
    generateQuestions: vi.fn(async () => ({
      topic: "React",
      role: "Frontend Engineer",
      questions: [
        {
          id: 1,
          question: "Why use AbortController?",
          focus_area: "Async cleanup",
          difficulty: "mid" as const,
          hint: "Think about unmounted components.",
        },
      ],
      meta: {
        model: "mock",
        temperature: 0.2,
        promptKey: "roundready-generate-questions",
        promptVersion: "v1",
        promptSource: "local" as const,
        fallbackUsed: false,
      },
    })),
    scoreAnswer: vi.fn(async () => ({
      score: 8,
      verdict: "Strong answer.",
      strengths: ["Clear explanation"],
      gaps: ["Mention error edge cases"],
      model_answer: "Pass signal to fetch and abort in cleanup.",
      follow_up_question: "What if the server ignores disconnect?",
      meta: {
        model: "mock",
        temperature: 0.2,
        promptKey: "roundready-score-answer",
        promptVersion: "v1",
        promptSource: "local" as const,
        fallbackUsed: false,
      },
    })),
    listPrompts: vi.fn(async () => ({
      source: "local" as const,
      defaultRef: "v1",
      cacheTtlSeconds: 300,
      tracingEnabled: false,
      tracingProject: null,
      prompts: [
        {
          key: "roundready-coach",
          version: "v1",
          source: "local" as const,
          fallback_used: false,
          availableLocalVersions: ["v1", "v2"],
        },
      ],
    })),
    refreshPrompts: vi.fn(async () => ({
      status: "ok",
      cleared: 1,
      prompts: [],
    })),
    ingestDocument: vi.fn(async () => ({
      fileName: "notes.md",
      sectionCount: 1,
      embeddingModel: "mock-embedding",
      dimensions: 3,
      chunks: [{ chunkIndex: 0, section: "Intro", text: "Hello", embedding: [1, 0, 0] }],
    })),
    embedQuery: vi.fn(async () => ({
      embedding: [1, 0, 0],
      model: "mock-embedding",
      dimensions: 3,
    })),
    listTools: vi.fn(async () => ({ maxToolSteps: 3, tools: [] })),
    invokeTool: vi.fn(async () => ({ ok: true, name: "mock", args: {}, result: {} })),
    runToolChat: vi.fn(async () => ({ reply: "ok", toolCalls: [], stepsUsed: 1 })),
    listMcpTools: vi.fn(async () => ({
      transport: "stdio",
      serverName: "RoundReady",
      protocolVersion: "test",
      tools: [],
      resources: [],
      promptCatalog: null,
    })),
    callMcpTool: vi.fn(async () => ({
      ok: true,
      transport: "stdio",
      name: "mock",
      args: {},
      result: {},
    })),
    startAgentPlan: vi.fn(),
    resumeAgentPlan: vi.fn(),
  };

  const fileRepo: FileRepository = {
    async countByUser(userId) {
      return files.filter((f) => f.userId === userId).length;
    },
    async listByChatForUser(chatId, userId) {
      return files.filter((f) => f.chatId === chatId && f.userId === userId);
    },
    async findByIdForUser(fileId, userId) {
      return files.find((f) => f.id === fileId && f.userId === userId) ?? null;
    },
    async create(input) {
      const f: FileRecord = { id: `f${idCounter++}`, ...input, createdAt: new Date().toISOString() };
      files.push(f);
      return f;
    },
    async deleteForUser(fileId, userId) {
      const idx = files.findIndex((f) => f.id === fileId && f.userId === userId);
      if (idx === -1) return false;
      files.splice(idx, 1);
      return true;
    },
    async deleteAllByChatForUser(chatId, userId) {
      for (let i = files.length - 1; i >= 0; i -= 1) {
        if (files[i].chatId === chatId && files[i].userId === userId) files.splice(i, 1);
      }
    },
  };

  const chunkRepo: ChunkRepository = {
    async insertMany(items) {
      chunks.push(...items);
    },
    async deleteByFileForUser(fileId, userId) {
      let removed = 0;
      for (let i = chunks.length - 1; i >= 0; i -= 1) {
        if (chunks[i].fileId === fileId && chunks[i].userId === userId) {
          chunks.splice(i, 1);
          removed += 1;
        }
      }
      return removed;
    },
    async deleteByChatForUser(chatId, userId) {
      let removed = 0;
      for (let i = chunks.length - 1; i >= 0; i -= 1) {
        if (chunks[i].chatId === chatId && chunks[i].userId === userId) {
          chunks.splice(i, 1);
          removed += 1;
        }
      }
      return removed;
    },
    async searchSimilarForUser() {
      return [];
    },
  };

  return {
    app: createApp({
      config: testConfig,
      userRepo,
      chatRepo,
      messageRepo,
      usageRepo,
      fileRepo,
      chunkRepo,
      studyPlanRepo: {
        getByUser: async () => null,
        upsertForUser: async (i) => ({
          id: "p1",
          ...i,
          approvedAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        }),
      },
      weakTopicRepo: {
        listByUser: async () => [],
        recordWeakTopic: async (userId, topic, lastScore) => ({
          id: "w1",
          userId,
          topic,
          lastScore,
          occurrences: 1,
          updatedAt: new Date().toISOString(),
        }),
      },
      aiClient,
    }),
    aiClient,
  };
}

describe("Phase 1 auth, isolation, streaming, and coaching", () => {
  it("protects chat routes when unauthenticated", async () => {
    const { app } = createTestHarness();
    const res = await request(app).get("/api/chats");
    expect(res.status).toBe(401);
  });

  it("isolates chats between users", async () => {
    const { app } = createTestHarness();

    const alice = await request(app)
      .post("/api/auth/signup")
      .send({ name: "Alice", email: "alice@example.com", password: "password123" });
    expect(alice.status).toBe(201);

    const bob = await request(app)
      .post("/api/auth/signup")
      .send({ name: "Bob", email: "bob@example.com", password: "password123" });
    expect(bob.status).toBe(201);

    const created = await request(app)
      .post("/api/chats")
      .set("Authorization", `Bearer ${alice.body.token}`)
      .send({});
    expect(created.status).toBe(201);
    const chatId = created.body.chat.id;

    const bobRead = await request(app)
      .get(`/api/chats/${chatId}`)
      .set("Authorization", `Bearer ${bob.body.token}`);
    expect(bobRead.status).toBe(404);

    const bobDelete = await request(app)
      .delete(`/api/chats/${chatId}`)
      .set("Authorization", `Bearer ${bob.body.token}`);
    expect(bobDelete.status).toBe(404);
  });

  it("streams replies, enforces daily message limit, and handles structured coaching", async () => {
    const { app } = createTestHarness();

    const signup = await request(app)
      .post("/api/auth/signup")
      .send({ name: "Alice", email: "alice@example.com", password: "password123" });
    const token = signup.body.token;

    const created = await request(app)
      .post("/api/chats")
      .set("Authorization", `Bearer ${token}`)
      .send({});
    const chatId = created.body.chat.id;

    const streamRes = await request(app)
      .post(`/api/chats/${chatId}/messages/stream`)
      .set("Authorization", `Bearer ${token}`)
      .send({ content: "Explain React effects", temperature: 0.7 });

    expect(streamRes.status).toBe(200);
    expect(streamRes.text).toContain("event: start");
    expect(streamRes.text).toContain("event: delta");
    expect(streamRes.text).toContain("Hello ");
    expect(streamRes.text).toContain("event: done");

    const qRes = await request(app)
      .post(`/api/chats/${chatId}/questions`)
      .set("Authorization", `Bearer ${token}`)
      .send({ topic: "React", role: "Frontend Engineer", count: 1, difficulty: "mid" });
    expect(qRes.status).toBe(200);
    expect(qRes.body.assistantMessage.kind).toBe("questions");
    expect(qRes.body.assistantMessage.structuredData.questions).toHaveLength(1);

    // maxMessagesPerDay is 2 in testConfig -> third request must return 429.
    const limitRes = await request(app)
      .post(`/api/chats/${chatId}/score`)
      .set("Authorization", `Bearer ${token}`)
      .send({
        topic: "React",
        question: "Why use AbortController?",
        answer: "To cancel stale requests.",
      });
    expect(limitRes.status).toBe(429);
  });

  it("protects and proxies prompt registry endpoints", async () => {
    const { app } = createTestHarness();

    const unauth = await request(app).get("/api/prompts");
    expect(unauth.status).toBe(401);

    const signup = await request(app)
      .post("/api/auth/signup")
      .send({ name: "Alice", email: "alice2@example.com", password: "password123" });
    const token = signup.body.token;

    const listRes = await request(app)
      .get("/api/prompts")
      .set("Authorization", `Bearer ${token}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.source).toBe("local");
    expect(listRes.body.prompts[0].version).toBe("v1");

    const refreshRes = await request(app)
      .post("/api/prompts/refresh")
      .set("Authorization", `Bearer ${token}`);
    expect(refreshRes.status).toBe(200);
    expect(refreshRes.body.status).toBe("ok");
  });
});
