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
import { cosineSimilarity } from "#utils/cosineSimilarity";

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
  maxFileSizeMb: 1,
  maxFilesPerUser: 1,
  ragTopK: 5,
  ragMinScore: 0.55,
  vectorIndexName: "vector_index",
  trustProxy: false,
  rateLimitEnabled: false,
};

function createRagHarness(queryVector: number[] = [1, 0, 0]) {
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
      const c = chats.find((item) => item.id === chatId && item.userId === userId);
      if (!c) return null;
      c.title = title;
      return c;
    },
    async touch() {},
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
      return messages.filter((m) => m.chatId === chatId && m.userId === userId).slice(-limit);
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
      const current = usage.get(key) ?? 0;
      if (current >= limit) return { allowed: false, count: current };
      usage.set(key, current + 1);
      return { allowed: true, count: current + 1 };
    },
    async refund() {},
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
    async deleteAllByChatForUser() {},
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
    async deleteByChatForUser() {
      return 0;
    },
    async searchSimilarForUser({ userId, chatId, queryEmbedding, topK }) {
      return chunks
        .filter((c) => c.userId === userId && c.chatId === chatId)
        .map((c) => ({
          fileId: c.fileId,
          fileName: c.fileName,
          section: c.section,
          text: c.text,
          score: cosineSimilarity(queryEmbedding, c.embedding),
        }))
        .sort((a, b) => b.score - a.score)
        .slice(0, topK);
    },
  };

  const streamChatSpy = vi.fn(async () => {
    const sse =
      `event: delta\ndata: {"text":"Grounded reply."}\n\n` +
      `event: meta\ndata: {"model":"mock","temperature":0.7,"inputTokens":20,"outputTokens":4,"promptKey":"roundready-rag-coach","promptVersion":"v1","promptSource":"local"}\n\n` +
      `event: done\ndata: {"status":"complete"}\n\n`;
    return new Response(sse, {
      status: 200,
      headers: { "Content-Type": "text/event-stream" },
    });
  });

  const aiClient: AiClient = {
    streamChat: streamChatSpy,
    generateQuestions: vi.fn(),
    scoreAnswer: vi.fn(),
    listPrompts: vi.fn(),
    refreshPrompts: vi.fn(),
    ingestDocument: vi.fn(async ({ fileName }) => ({
      fileName,
      sectionCount: 2,
      embeddingModel: "mock-embedding",
      dimensions: 3,
      chunks: [
        { chunkIndex: 0, section: "Page 1", text: "Redis caches hot keys in RAM.", embedding: [1, 0, 0] },
      ],
    })),
    embedQuery: vi.fn(async () => ({
      embedding: queryVector,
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
    chunks,
    streamChatSpy,
  };
}

describe("Phase 3 RAG upload, isolation, citations, and cascade delete", () => {
  it("uploads file, enforces caps & isolation, cites sources, and cascade-deletes chunks", async () => {
    const { app, chunks, streamChatSpy } = createRagHarness([1, 0, 0]);

    const alice = await request(app)
      .post("/api/auth/signup")
      .send({ name: "Alice", email: "alice@rag.test", password: "password123" });
    const bob = await request(app)
      .post("/api/auth/signup")
      .send({ name: "Bob", email: "bob@rag.test", password: "password123" });

    const chatRes = await request(app)
      .post("/api/chats")
      .set("Authorization", `Bearer ${alice.body.token}`)
      .send({});
    const chatId = chatRes.body.chat.id;

    // Unsupported type -> 400
    const badType = await request(app)
      .post("/api/files")
      .set("Authorization", `Bearer ${alice.body.token}`)
      .field("chatId", chatId)
      .attach("file", Buffer.from("fake"), "avatar.png");
    expect(badType.status).toBe(400);
    expect(badType.body.code).toBe("unsupported_file_type");

    // Oversized unsupported type -> still 400 unsupported_file_type (not misleading 413)
    const oversizedBadType = await request(app)
      .post("/api/files")
      .set("Authorization", `Bearer ${alice.body.token}`)
      .field("chatId", chatId)
      .attach("file", Buffer.alloc(1024 * 1024 + 10), "video.mp4");
    expect(oversizedBadType.status).toBe(400);
    expect(oversizedBadType.body.code).toBe("unsupported_file_type");

    // Valid upload -> 201 and chunks saved
    const upload = await request(app)
      .post("/api/files")
      .set("Authorization", `Bearer ${alice.body.token}`)
      .field("chatId", chatId)
      .attach("file", Buffer.from("# Caching\nRedis caches hot keys."), "notes.md");
    expect(upload.status).toBe(201);
    const fileId = upload.body.file.id;
    expect(chunks).toHaveLength(1);

    // Per-user file limit (1 in testConfig) -> 429
    const overCap = await request(app)
      .post("/api/files")
      .set("Authorization", `Bearer ${alice.body.token}`)
      .field("chatId", chatId)
      .attach("file", Buffer.from("extra"), "extra.txt");
    expect(overCap.status).toBe(429);

    // Bob cannot delete Alice's file -> 404
    const bobDelete = await request(app)
      .delete(`/api/files/${fileId}`)
      .set("Authorization", `Bearer ${bob.body.token}`);
    expect(bobDelete.status).toBe(404);

    // RAG chat attaches citations and marks grounded = true
    const ragRes = await request(app)
      .post(`/api/chats/${chatId}/messages/stream`)
      .set("Authorization", `Bearer ${alice.body.token}`)
      .send({ content: "How does caching work?" });
    expect(ragRes.status).toBe(200);
    expect(ragRes.text).toContain('"grounded":true');
    expect(ragRes.text).toContain('"fileName":"notes.md"');
    expect(streamChatSpy).toHaveBeenCalledWith(
      expect.objectContaining({ ragEnabled: true, ragLowConfidence: false })
    );

    // Delete removes file AND its chunks/embeddings
    const del = await request(app)
      .delete(`/api/files/${fileId}`)
      .set("Authorization", `Bearer ${alice.body.token}`);
    expect(del.status).toBe(200);
    expect(del.body.deletedChunks).toBe(1);
    expect(chunks).toHaveLength(0);
  });

  it("flags grounded=false when retrieved chunk score is below RAG_MIN_SCORE", async () => {
    const { app, streamChatSpy } = createRagHarness([0, 1, 0]); // orthogonal -> score 0

    const alice = await request(app)
      .post("/api/auth/signup")
      .send({ name: "Alice", email: "alice2@rag.test", password: "password123" });
    const chatRes = await request(app)
      .post("/api/chats")
      .set("Authorization", `Bearer ${alice.body.token}`)
      .send({});
    const chatId = chatRes.body.chat.id;

    await request(app)
      .post("/api/files")
      .set("Authorization", `Bearer ${alice.body.token}`)
      .field("chatId", chatId)
      .attach("file", Buffer.from("Redis caching notes"), "notes.md");

    const res = await request(app)
      .post(`/api/chats/${chatId}/messages/stream`)
      .set("Authorization", `Bearer ${alice.body.token}`)
      .send({ content: "What is the capital of France?" });

    expect(res.status).toBe(200);
    expect(res.text).toContain('"grounded":false');
    expect(streamChatSpy).toHaveBeenCalledWith(
      expect.objectContaining({ ragEnabled: true, ragLowConfidence: true })
    );
  });
});
