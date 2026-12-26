import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { createApp } from "#app";
import type { AppConfig } from "#config";
import type { AiClient } from "#services/aiClientService";
import type { StoredUser } from "#types/domain";

function makeConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  return {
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
    ...overrides,
  };
}

function makeTestApp(overrides: Partial<AppConfig> = {}) {
  const users: StoredUser[] = [];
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
    listMcpTools: vi.fn(),
    callMcpTool: vi.fn(),
    startAgentPlan: vi.fn(),
    resumeAgentPlan: vi.fn(),
  };

  return createApp({
    config: makeConfig(overrides),
    userRepo: {
      findByEmail: async (email) => users.find((u) => u.email === email) ?? null,
      findById: async (id) => users.find((u) => u.id === id) ?? null,
      create: async (input) => {
        const u: StoredUser = { id: "u1", ...input, createdAt: new Date().toISOString() };
        users.push(u);
        return u;
      },
    },
    chatRepo: {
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
    },
    messageRepo: {
      listByChatForUser: async () => [],
      listRecentForContext: async () => [],
      create: async (i) => ({ id: "m1", ...i, createdAt: new Date().toISOString() }),
      updateMessageData: async () => null,
      deleteLastAssistantMessage: async () => null,
      deleteAllByChatForUser: async () => {},
    },
    usageRepo: {
      getCount: async () => 0,
      tryConsume: async () => ({ allowed: true, count: 1 }),
      refund: async () => {},
    },
    fileRepo: {
      countByUser: async () => 0,
      listByChatForUser: async () => [],
      findByIdForUser: async () => null,
      create: async (i) => ({ id: "f1", ...i, createdAt: new Date().toISOString() }),
      deleteForUser: async () => true,
      deleteAllByChatForUser: async () => {},
    },
    chunkRepo: {
      insertMany: async () => {},
      deleteByFileForUser: async () => 0,
      deleteByChatForUser: async () => 0,
      searchSimilarForUser: async () => [],
    },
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

describe("Phase 9 production hardening", () => {
  it("sets Helmet security headers and echoes a safe X-Request-Id", async () => {
    const app = makeTestApp();
    const res = await request(app).get("/health").set("X-Request-Id", "req-test-12345");

    expect(res.status).toBe(200);
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers["x-powered-by"]).toBeUndefined();
    expect(res.headers["x-request-id"]).toBe("req-test-12345");
  });

  it("rate-limits /api/auth/login with HTTP 429 while keeping /health exempt", async () => {
    const app = makeTestApp({ rateLimitEnabled: true });

    let saw429 = false;
    for (let i = 0; i < 12; i += 1) {
      const res = await request(app)
        .post("/api/auth/login")
        .send({ email: "nobody@test.dev", password: "wrongpassword" });
      if (res.status === 429) {
        expect(res.body.code).toBe("rate_limited");
        saw429 = true;
        break;
      }
    }
    expect(saw429).toBe(true);

    const health = await request(app).get("/health");
    expect(health.status).toBe(200);
  });
});
