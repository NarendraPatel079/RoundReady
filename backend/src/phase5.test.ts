import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { createApp } from "#app";
import type { AppConfig } from "#config";
import type {
  ChatRepository,
  ChunkRepository,
  FileRepository,
  MessageRepository,
  StudyPlanRepository,
  UsageRepository,
  UserRepository,
  WeakTopicRepository,
} from "#repositories/mongoRepositories";
import type { AiClient } from "#services/aiClientService";
import type { StoredUser } from "#types/domain";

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

function createMcpHarness() {
  const users: StoredUser[] = [];
  const userRepo: UserRepository = {
    async findByEmail(email) {
      return users.find((u) => u.email === email) ?? null;
    },
    async findById(id) {
      return users.find((u) => u.id === id) ?? null;
    },
    async create(input) {
      const u: StoredUser = { id: `u${users.length + 1}`, ...input, createdAt: new Date().toISOString() };
      users.push(u);
      return u;
    },
  };
  const chatRepo: ChatRepository = {
    listByUser: async () => [],
    findByIdForUser: async () => null,
    create: async (userId, title) => ({
      id: "c1",
      userId,
      title,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }),
    renameForUser: async () => null,
    touch: async () => {},
    deleteForUser: async () => true,
  };
  const messageRepo: MessageRepository = {
    listByChatForUser: async () => [],
    listRecentForContext: async () => [],
    create: async (i) => ({ id: "m1", ...i, createdAt: new Date().toISOString() }),
    updateMessageData: async () => null,
    deleteLastAssistantMessage: async () => null,
    deleteAllByChatForUser: async () => {},
  };
  const studyPlanRepo: StudyPlanRepository = {
    getByUser: async () => null,
    upsertForUser: async (i) => ({
      id: "p1",
      ...i,
      approvedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }),
  };
  const weakTopicRepo: WeakTopicRepository = {
    listByUser: async () => [],
    recordWeakTopic: async (userId, topic, lastScore) => ({
      id: "w1",
      userId,
      topic,
      lastScore,
      occurrences: 1,
      updatedAt: new Date().toISOString(),
    }),
  };
  const usageRepo: UsageRepository = {
    getCount: async () => 0,
    tryConsume: async () => ({ allowed: true, count: 1 }),
    refund: async () => {},
  };
  const fileRepo: FileRepository = {
    countByUser: async () => 0,
    listByChatForUser: async () => [],
    findByIdForUser: async () => null,
    create: async (i) => ({ id: "f1", ...i, createdAt: new Date().toISOString() }),
    deleteForUser: async () => true,
    deleteAllByChatForUser: async () => {},
  };
  const chunkRepo: ChunkRepository = {
    insertMany: async () => {},
    deleteByFileForUser: async () => 0,
    deleteByChatForUser: async () => 0,
    searchSimilarForUser: async () => [],
  };

  const aiClient: AiClient = {
    streamChat: vi.fn(),
    generateQuestions: vi.fn(),
    scoreAnswer: vi.fn(),
    listPrompts: vi.fn(),
    refreshPrompts: vi.fn(),
    ingestDocument: vi.fn(),
    embedQuery: vi.fn(),
    listTools: vi.fn(),
    invokeTool: vi.fn(),
    runToolChat: vi.fn(),
    listMcpTools: vi.fn(async () => ({
      transport: "stdio",
      serverName: "RoundReady",
      protocolVersion: "2025-03-26",
      tools: [
        { name: "score_readiness", description: "Score mock scores", inputSchema: {} },
      ],
      resources: [
        { uri: "roundready://prompts", name: "prompts", description: "Prompt metadata" },
      ],
      promptCatalog: { source: "local" },
    })),
    callMcpTool: vi.fn(async ({ name, args }) => ({
      ok: true,
      transport: "stdio",
      name,
      args,
      result: { average_score: 7.5 },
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
    studyPlanRepo,
    weakTopicRepo,
    aiClient,
  });
}

describe("Phase 5 MCP proxy endpoints", () => {
  it("protects /api/mcp/* and proxies live discovery and calls", async () => {
    const app = createMcpHarness();

    expect((await request(app).get("/api/mcp/tools")).status).toBe(401);

    const signup = await request(app)
      .post("/api/auth/signup")
      .send({ name: "Alice", email: "alice@mcp.test", password: "password123" });
    const token = signup.body.token;

    const caps = await request(app)
      .get("/api/mcp/tools")
      .set("Authorization", `Bearer ${token}`);
    expect(caps.status).toBe(200);
    expect(caps.body.serverName).toBe("RoundReady");
    expect(caps.body.transport).toBe("stdio");

    const call = await request(app)
      .post("/api/mcp/call")
      .set("Authorization", `Bearer ${token}`)
      .send({ name: "score_readiness", args: { scores: [6, 7, 8, 9] } });
    expect(call.status).toBe(200);
    expect(call.body.result.average_score).toBe(7.5);
  });
});
