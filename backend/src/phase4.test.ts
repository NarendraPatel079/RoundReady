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
import type { ChatRecord, MessageRecord, StoredUser } from "#types/domain";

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
  maxMessagesPerDay: 20,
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

function createToolsHarness() {
  let idCounter = 1;
  const users: StoredUser[] = [];
  const chats: ChatRecord[] = [];
  const messages: MessageRecord[] = [];
  const usage = new Map<string, number>();

  const userRepo: UserRepository = {
    async findByEmail(email) {
      return users.find((u) => u.email === email) ?? null;
    },
    async findById(id) {
      return users.find((u) => u.id === id) ?? null;
    },
    async create(input) {
      const u: StoredUser = { id: `u${idCounter++}`, ...input, createdAt: new Date().toISOString() };
      users.push(u);
      return u;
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
      const c: ChatRecord = { id: `c${idCounter++}`, userId, title, createdAt: now, updatedAt: now };
      chats.push(c);
      return c;
    },
    async renameForUser(chatId, userId, title) {
      const c = chats.find((x) => x.id === chatId && x.userId === userId);
      if (!c) return null;
      c.title = title;
      return c;
    },
    async touch() {},
    async deleteForUser() {
      return true;
    },
  };
  const messageRepo: MessageRepository = {
    async listByChatForUser(chatId, userId) {
      return messages.filter((m) => m.chatId === chatId && m.userId === userId);
    },
    async listRecentForContext() {
      return [];
    },
    async create(input) {
      const m: MessageRecord = { id: `m${idCounter++}`, ...input, createdAt: new Date().toISOString() };
      messages.push(m);
      return m;
    },
    async updateMessageData() {
      return null;
    },
    async deleteLastAssistantMessage() {
      return null;
    },
    async deleteAllByChatForUser() {},
  };
  const usageRepo: UsageRepository = {
    async getCount(userId, dateKey) {
      return usage.get(`${userId}:${dateKey}`) ?? 0;
    },
    async tryConsume(userId, dateKey, limit) {
      const key = `${userId}:${dateKey}`;
      const curr = usage.get(key) ?? 0;
      if (curr >= limit) return { allowed: false, count: curr };
      usage.set(key, curr + 1);
      return { allowed: true, count: curr + 1 };
    },
    async refund() {},
  };
  const fileRepo: FileRepository = {
    async countByUser() {
      return 0;
    },
    async listByChatForUser() {
      return [];
    },
    async findByIdForUser() {
      return null;
    },
    async create(input) {
      return { id: `f${idCounter++}`, ...input, createdAt: new Date().toISOString() };
    },
    async deleteForUser() {
      return true;
    },
    async deleteAllByChatForUser() {},
  };
  const chunkRepo: ChunkRepository = {
    async insertMany() {},
    async deleteByFileForUser() {
      return 0;
    },
    async deleteByChatForUser() {
      return 0;
    },
    async searchSimilarForUser() {
      return [];
    },
  };

  const aiClient: AiClient = {
    streamChat: vi.fn(),
    generateQuestions: vi.fn(),
    scoreAnswer: vi.fn(),
    listPrompts: vi.fn(),
    refreshPrompts: vi.fn(),
    ingestDocument: vi.fn(),
    embedQuery: vi.fn(),
    listTools: vi.fn(async () => ({
      maxToolSteps: 3,
      tools: [
        {
          name: "calculate_study_schedule",
          description: "Compute revision plan",
          inputSchema: {},
        },
      ],
    })),
    invokeTool: vi.fn(async ({ name, args }) => ({
      ok: true,
      name,
      args,
      result: { total_hours: 12 },
    })),
    runToolChat: vi.fn(async () => ({
      reply: "Your 2-week plan totals **12 hours**.",
      toolCalls: [
        {
          ok: true,
          name: "calculate_study_schedule",
          args: { weak_topics: ["React Hooks", "Redis"], hours_per_week: 6, weeks: 2 },
          result: { total_hours: 12, hours_per_topic: 6 },
        },
      ],
      stepsUsed: 2,
      meta: {
        model: "mock-tools",
        temperature: 0.2,
        promptKey: "roundready-tools-coach",
        promptVersion: "v1",
        promptSource: "local" as const,
      },
    })),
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

  return createApp({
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
  });
}

describe("Phase 4 LangChain tools endpoints", () => {
  it("protects /api/tools, saves tool run in chat, and enforces ownership", async () => {
    const app = createToolsHarness();

    expect((await request(app).get("/api/tools")).status).toBe(401);

    const alice = await request(app)
      .post("/api/auth/signup")
      .send({ name: "Alice", email: "alice@tools.test", password: "password123" });
    const bob = await request(app)
      .post("/api/auth/signup")
      .send({ name: "Bob", email: "bob@tools.test", password: "password123" });

    const listRes = await request(app)
      .get("/api/tools")
      .set("Authorization", `Bearer ${alice.body.token}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.tools[0].name).toBe("calculate_study_schedule");

    const chatRes = await request(app)
      .post("/api/chats")
      .set("Authorization", `Bearer ${alice.body.token}`)
      .send({});
    const chatId = chatRes.body.chat.id;

    const bobRun = await request(app)
      .post(`/api/chats/${chatId}/tools`)
      .set("Authorization", `Bearer ${bob.body.token}`)
      .send({ message: "Plan my week" });
    expect(bobRun.status).toBe(404);

    const runRes = await request(app)
      .post(`/api/chats/${chatId}/tools`)
      .set("Authorization", `Bearer ${alice.body.token}`)
      .send({ message: "Plan React Hooks and Redis for 6 hrs/week" });
    expect(runRes.status).toBe(200);
    expect(runRes.body.assistantMessage.kind).toBe("tools");
    expect(runRes.body.assistantMessage.structuredData.toolCalls).toHaveLength(1);
    expect(runRes.body.assistantMessage.meta.promptKey).toBe("roundready-tools-coach");
  });
});
