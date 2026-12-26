import cors from "cors";
import express, { type Express } from "express";
import helmet from "helmet";
import type { AppConfig } from "#config";
import { createAuthController } from "#controllers/authController";
import { createChatController } from "#controllers/chatController";
import { createFileController } from "#controllers/fileController";
import { errorHandler, notFoundHandler } from "#middleware/errorHandler";
import { createRateLimiters } from "#middleware/rateLimiters";
import { createRequestLogger } from "#middleware/requestLogger";
import { createRequireAuth } from "#middleware/requireAuth";
import {
  createMongoRepositories,
  type ChatRepository,
  type ChunkRepository,
  type FileRepository,
  type MessageRepository,
  type StudyPlanRepository,
  type UsageRepository,
  type UserRepository,
  type WeakTopicRepository,
} from "#repositories/mongoRepositories";
import { createAgentRouter } from "#routes/agentRoutes";
import { createAuthRouter } from "#routes/authRoutes";
import { createChatRouter } from "#routes/chatRoutes";
import { createFileRouter } from "#routes/fileRoutes";
import { createMcpRouter } from "#routes/mcpRoutes";
import { createPromptRouter } from "#routes/promptRoutes";
import { createToolRouter } from "#routes/toolRoutes";
import { createAiClient, type AiClient } from "#services/aiClientService";
import { createAuthService } from "#services/authService";

export interface AppDependencies {
  config: AppConfig;
  fetchImpl?: typeof fetch;
  userRepo?: UserRepository;
  chatRepo?: ChatRepository;
  messageRepo?: MessageRepository;
  usageRepo?: UsageRepository;
  fileRepo?: FileRepository;
  chunkRepo?: ChunkRepository;
  studyPlanRepo?: StudyPlanRepository;
  weakTopicRepo?: WeakTopicRepository;
  aiClient?: AiClient;
}

interface AiServiceHealth {
  status: "ok" | "unreachable";
  latencyMs?: number;
  version?: string;
  error?: string;
}

async function checkAiService(
  aiServiceUrl: string,
  timeoutMs: number,
  fetchImpl: typeof fetch
): Promise<AiServiceHealth> {
  const start = performance.now();

  try {
    const response = await fetchImpl(`${aiServiceUrl}/health`, {
      signal: AbortSignal.timeout(timeoutMs),
    });
    const latencyMs = Math.round(performance.now() - start);

    if (!response.ok) {
      return {
        status: "unreachable",
        latencyMs,
        error: `AI service responded with HTTP ${response.status}`,
      };
    }

    const body = (await response.json()) as { status?: string; version?: string };
    if (body.status !== "ok") {
      return {
        status: "unreachable",
        latencyMs,
        error: "AI service returned unexpected health payload",
      };
    }

    return {
      status: "ok",
      latencyMs,
      version: body.version,
    };
  } catch (err) {
    const latencyMs = Math.round(performance.now() - start);
    const errorMessage =
      err instanceof Error && err.name === "TimeoutError"
        ? "AI service timed out (it may be waking from sleep)"
        : "Unable to reach AI service";

    return {
      status: "unreachable",
      latencyMs,
      error: errorMessage,
    };
  }
}

export function createApp({
  config,
  fetchImpl = fetch,
  userRepo,
  chatRepo,
  messageRepo,
  usageRepo,
  fileRepo,
  chunkRepo,
  studyPlanRepo,
  weakTopicRepo,
  aiClient,
}: AppDependencies): Express {
  const app = express();

  if (config.trustProxy) {
    // Render sits behind a single reverse proxy; trust 1 hop so rate limits see real client IPs.
    app.set("trust proxy", 1);
  }

  const limiters = createRateLimiters({ enabled: config.rateLimitEnabled });

  app.use(createRequestLogger({ enabled: config.nodeEnv !== "test" }));
  app.use(helmet());
  app.use(
    cors({
      origin: config.corsOrigin,
      allowedHeaders: ["Content-Type", "Authorization", "X-Request-Id"],
      exposedHeaders: ["X-Request-Id"],
    })
  );
  // Protect the event loop and memory against oversized JSON payloads.
  app.use(express.json({ limit: "100kb" }));
  app.use("/api", limiters.apiLimiter);

  // Liveness endpoint for Render health checks; does not depend on ai-service or MongoDB.
  app.get("/health", (_req, res) => {
    res.json({
      status: "ok",
      service: "backend",
      appName: config.appName,
      version: config.appVersion,
      environment: config.nodeEnv,
    });
  });

  // Aggregate status for the frontend; returns 200 with "degraded" if ai-service is down/sleeping.
  app.get("/api/health", async (_req, res) => {
    const aiService = await checkAiService(
      config.aiServiceUrl,
      config.aiServiceTimeoutMs,
      fetchImpl
    );

    res.json({
      status: aiService.status === "ok" ? "ok" : "degraded",
      service: "backend",
      appName: config.appName,
      version: config.appVersion,
      environment: config.nodeEnv,
      aiService,
    });
  });

  const needsMongo = !(
    userRepo &&
    chatRepo &&
    messageRepo &&
    usageRepo &&
    fileRepo &&
    chunkRepo &&
    studyPlanRepo &&
    weakTopicRepo
  );
  const defaultRepos = needsMongo ? createMongoRepositories() : null;
  const resolvedUserRepo = userRepo ?? defaultRepos!.userRepo;
  const resolvedChatRepo = chatRepo ?? defaultRepos!.chatRepo;
  const resolvedMessageRepo = messageRepo ?? defaultRepos!.messageRepo;
  const resolvedUsageRepo = usageRepo ?? defaultRepos!.usageRepo;
  const resolvedFileRepo = fileRepo ?? defaultRepos!.fileRepo;
  const resolvedChunkRepo = chunkRepo ?? defaultRepos!.chunkRepo;
  const resolvedStudyPlanRepo = studyPlanRepo ?? defaultRepos!.studyPlanRepo;
  const resolvedWeakTopicRepo = weakTopicRepo ?? defaultRepos!.weakTopicRepo;

  const resolvedAiClient =
    aiClient ??
    createAiClient({
      baseUrl: config.aiServiceUrl,
      internalApiKey: config.internalApiKey,
      timeoutMs: config.aiServiceTimeoutMs,
      fetchImpl,
    });

  const requireAuth = createRequireAuth(config.jwtSecret);
  const authService = createAuthService({
    userRepo: resolvedUserRepo,
    jwtSecret: config.jwtSecret,
    jwtExpiresIn: config.jwtExpiresIn,
  });
  const authController = createAuthController({
    authService,
    usageRepo: resolvedUsageRepo,
    maxMessagesPerDay: config.maxMessagesPerDay,
  });
  const chatController = createChatController({
    chatRepo: resolvedChatRepo,
    messageRepo: resolvedMessageRepo,
    usageRepo: resolvedUsageRepo,
    fileRepo: resolvedFileRepo,
    chunkRepo: resolvedChunkRepo,
    studyPlanRepo: resolvedStudyPlanRepo,
    weakTopicRepo: resolvedWeakTopicRepo,
    aiClient: resolvedAiClient,
    maxMessagesPerDay: config.maxMessagesPerDay,
    maxContextMessages: config.maxContextMessages,
    defaultChatTemperature: config.llmChatTemperature,
    defaultScoreTemperature: config.llmScoreTemperature,
    ragTopK: config.ragTopK,
    ragMinScore: config.ragMinScore,
    vectorIndexName: config.vectorIndexName,
  });
  const fileController = createFileController({
    chatRepo: resolvedChatRepo,
    fileRepo: resolvedFileRepo,
    chunkRepo: resolvedChunkRepo,
    aiClient: resolvedAiClient,
    maxFilesPerUser: config.maxFilesPerUser,
    maxFileSizeMb: config.maxFileSizeMb,
  });

  app.use("/api/auth", createAuthRouter(authController, requireAuth, limiters.authLimiter));
  app.use("/api/chats", createChatRouter(chatController, requireAuth));
  app.use(
    "/api/files",
    createFileRouter(fileController, requireAuth, config.maxFileSizeMb, limiters.uploadLimiter)
  );
  app.use("/api/prompts", createPromptRouter(resolvedAiClient, requireAuth));
  app.use("/api/tools", createToolRouter(resolvedAiClient, requireAuth));
  app.use("/api/mcp", createMcpRouter(resolvedAiClient, requireAuth));
  app.use(
    "/api/agent",
    createAgentRouter(
      { studyPlanRepo: resolvedStudyPlanRepo, weakTopicRepo: resolvedWeakTopicRepo },
      requireAuth
    )
  );

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
