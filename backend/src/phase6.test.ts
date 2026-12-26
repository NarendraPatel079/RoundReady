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
import type {
  AgentPlanData,
  ChatRecord,
  MessageRecord,
  StoredUser,
  StudyPlanRecord,
  WeakTopicRecord,
} from "#types/domain";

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

function createPhase6Harness() {
  const users: StoredUser[] = [];
  const chats: ChatRecord[] = [];
  const messages: MessageRecord[] = [];
  const studyPlans = new Map<string, StudyPlanRecord>();
  const weakTopics: WeakTopicRecord[] = [];
  const threads = new Map<string, AgentPlanData>();
  let idCounter = 1;

  const userRepo: UserRepository = {
    async findByEmail(email) {
      return users.find((u) => u.email === email) ?? null;
    },
    async findById(id) {
      return users.find((u) => u.id === id) ?? null;
    },
    async create(input) {
      const u: StoredUser = {
        id: `u${idCounter++}`,
        ...input,
        createdAt: new Date().toISOString(),
      };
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
      const m: MessageRecord = {
        id: `m${idCounter++}`,
        ...input,
        createdAt: new Date().toISOString(),
      };
      messages.push(m);
      return m;
    },
    async updateMessageData(messageId, userId, content, structuredData) {
      const msg = messages.find((m) => m.id === messageId && m.userId === userId);
      if (!msg) return null;
      msg.content = content;
      msg.structuredData = structuredData;
      return msg;
    },
    async deleteLastAssistantMessage() {
      return null;
    },
    async deleteAllByChatForUser() {},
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
    create: async (i) => ({ id: `f${idCounter++}`, ...i, createdAt: new Date().toISOString() }),
    deleteForUser: async () => true,
    deleteAllByChatForUser: async () => {},
  };

  const chunkRepo: ChunkRepository = {
    insertMany: async () => {},
    deleteByFileForUser: async () => 0,
    deleteByChatForUser: async () => 0,
    searchSimilarForUser: async () => [],
  };

  const studyPlanRepo: StudyPlanRepository = {
    async getByUser(userId) {
      return studyPlans.get(userId) ?? null;
    },
    async upsertForUser({ userId, weakTopics: topics, hoursPerWeek, weeks, planData }) {
      const now = new Date().toISOString();
      const record: StudyPlanRecord = {
        id: `p${idCounter++}`,
        userId,
        weakTopics: topics,
        hoursPerWeek,
        weeks,
        planData,
        approvedAt: now,
        updatedAt: now,
      };
      studyPlans.set(userId, record);
      return record;
    },
  };

  const weakTopicRepo: WeakTopicRepository = {
    async listByUser(userId) {
      return weakTopics.filter((w) => w.userId === userId);
    },
    async recordWeakTopic(userId, topic, score) {
      const existing = weakTopics.find(
        (w) => w.userId === userId && w.topic.toLowerCase() === topic.toLowerCase()
      );
      if (existing) {
        existing.lastScore = score;
        existing.occurrences += 1;
        existing.updatedAt = new Date().toISOString();
        return existing;
      }
      const created: WeakTopicRecord = {
        id: `w${idCounter++}`,
        userId,
        topic,
        lastScore: score,
        occurrences: 1,
        updatedAt: new Date().toISOString(),
      };
      weakTopics.push(created);
      return created;
    },
  };

  const aiClient: AiClient = {
    streamChat: vi.fn(),
    generateQuestions: vi.fn(),
    scoreAnswer: vi.fn(async () => ({
      score: 5,
      verdict: "Needs stronger depth on cleanup.",
      strengths: ["Mentioned useEffect"],
      gaps: ["Missed AbortController"],
      model_answer: "Return a cleanup function that aborts the fetch.",
      follow_up_question: "How do you prevent race conditions?",
    })),
    listPrompts: vi.fn(),
    refreshPrompts: vi.fn(),
    ingestDocument: vi.fn(),
    embedQuery: vi.fn(),
    listTools: vi.fn(),
    invokeTool: vi.fn(),
    runToolChat: vi.fn(),
    listMcpTools: vi.fn(),
    callMcpTool: vi.fn(),
    startAgentPlan: vi.fn(async ({ weakTopics: topics, hoursPerWeek, weeks }) => {
      const threadId = `thread-${idCounter++}`;
      const plan: AgentPlanData = {
        status: "awaiting_approval",
        threadId,
        weakTopics: topics,
        hoursPerWeek,
        weeks,
        draftPlan: {
          total_hours: hoursPerWeek * weeks,
          hours_per_topic: Number(((hoursPerWeek * weeks) / topics.length).toFixed(2)),
          schedule: [{ week: 1, hours: hoursPerWeek, focus: topics }],
        },
        attempts: 1,
        stepsUsed: 2,
        nodeTrace: ["validate_and_analyze", "draft_plan", "human_approval (paused)"],
        summary: "Draft ready — please approve before saving.",
      };
      threads.set(threadId, plan);
      return plan;
    }),
    resumeAgentPlan: vi.fn(async ({ threadId, decision, feedback }) => {
      const existing = threads.get(threadId);
      if (!existing) {
        throw new Error("Thread not found");
      }
      const next: AgentPlanData = {
        ...existing,
        status: decision === "approve" ? "approved" : "rejected",
        stepsUsed: existing.stepsUsed + 2,
        nodeTrace: [...existing.nodeTrace.slice(0, 2), "human_approval", "finalize_plan"],
        summary:
          decision === "approve"
            ? "Approved and saved your revision plan."
            : "Plan rejected — previous study plan kept unchanged.",
        feedback: feedback ?? null,
      };
      threads.delete(threadId);
      return next;
    }),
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
      studyPlanRepo,
      weakTopicRepo,
      aiClient,
    }),
    studyPlans,
    weakTopics,
  };
}

describe("Phase 6 LangGraph agent & approval gating", () => {
  it("records weak topics on score <= 6, pauses without saving, rejects cleanly, and saves only on approve", async () => {
    const { app, studyPlans } = createPhase6Harness();

    const alice = await request(app)
      .post("/api/auth/signup")
      .send({ name: "Alice", email: "alice@agent.test", password: "password123" });
    const token = alice.body.token;

    const bob = await request(app)
      .post("/api/auth/signup")
      .send({ name: "Bob", email: "bob@agent.test", password: "password123" });
    const bobToken = bob.body.token;

    const chatRes = await request(app)
      .post("/api/chats")
      .set("Authorization", `Bearer ${token}`)
      .send({ title: "Revision coach" });
    const chatId = chatRes.body.chat.id;

    // 1. Low score (5/10) automatically records weak topic memory.
    const scored = await request(app)
      .post(`/api/chats/${chatId}/score`)
      .set("Authorization", `Bearer ${token}`)
      .send({
        topic: "React Hooks",
        question: "Explain AbortController cleanup",
        answer: "Use useEffect.",
      });
    expect(scored.status).toBe(200);
    expect(scored.body.recordedWeakTopic).toBe("React Hooks");

    const memBefore = await request(app)
      .get("/api/agent/memory")
      .set("Authorization", `Bearer ${token}`);
    expect(memBefore.body.weakTopics).toHaveLength(1);
    expect(memBefore.body.weakTopics[0].topic).toBe("React Hooks");
    expect(memBefore.body.studyPlan).toBeNull();

    // 2. Starting a plan pauses at human_approval and leaves StudyPlan UNSAVED.
    const draft1 = await request(app)
      .post(`/api/chats/${chatId}/agent/plan`)
      .set("Authorization", `Bearer ${token}`)
      .send({ weakTopics: ["Redis"], hoursPerWeek: 6, weeks: 2 });
    expect(draft1.status).toBe(200);
    const proposal1 = draft1.body.assistantMessage;
    expect(proposal1.kind).toBe("plan_proposal");
    expect(proposal1.structuredData.status).toBe("awaiting_approval");
    // Merged input topic + remembered weak topic!
    expect(proposal1.structuredData.weakTopics).toEqual(["Redis", "React Hooks"]);
    expect(studyPlans.size).toBe(0);

    // 3. Cross-user isolation: Bob cannot resume Alice's chat.
    const crossUser = await request(app)
      .post(`/api/chats/${chatId}/agent/resume`)
      .set("Authorization", `Bearer ${bobToken}`)
      .send({ threadId: proposal1.structuredData.threadId, decision: "approve" });
    expect(crossUser.status).toBe(404);
    expect(studyPlans.size).toBe(0);

    // 4. Reject leaves StudyPlan UNCHANGED (null).
    const rejected = await request(app)
      .post(`/api/chats/${chatId}/agent/resume`)
      .set("Authorization", `Bearer ${token}`)
      .send({
        threadId: proposal1.structuredData.threadId,
        messageId: proposal1.id,
        decision: "reject",
        feedback: "Too many hours on Redis.",
      });
    expect(rejected.status).toBe(200);
    expect(rejected.body.result.status).toBe("rejected");
    expect(rejected.body.savedPlan).toBeNull();
    expect(rejected.body.assistantMessage.structuredData.status).toBe("rejected");
    expect(studyPlans.size).toBe(0);

    // 5. Draft again and Approve -> StudyPlan is now persisted scoped to Alice.
    const draft2 = await request(app)
      .post(`/api/chats/${chatId}/agent/plan`)
      .set("Authorization", `Bearer ${token}`)
      .send({ weakTopics: ["React Hooks"], hoursPerWeek: 5, weeks: 2 });
    const proposal2 = draft2.body.assistantMessage;

    const approved = await request(app)
      .post(`/api/chats/${chatId}/agent/resume`)
      .set("Authorization", `Bearer ${token}`)
      .send({
        threadId: proposal2.structuredData.threadId,
        messageId: proposal2.id,
        decision: "approve",
      });
    expect(approved.status).toBe(200);
    expect(approved.body.result.status).toBe("approved");
    expect(approved.body.savedPlan).not.toBeNull();
    expect(approved.body.savedPlan.hoursPerWeek).toBe(5);
    expect(studyPlans.size).toBe(1);

    const memAfter = await request(app)
      .get("/api/agent/memory")
      .set("Authorization", `Bearer ${token}`);
    expect(memAfter.body.studyPlan.hoursPerWeek).toBe(5);
  });
});
