import cors from "cors";
import express, { type Express } from "express";
import type { AppConfig } from "#config";
import { createAuthController } from "#controllers/authController";
import { createChatController } from "#controllers/chatController";
import { errorHandler, notFoundHandler } from "#middleware/errorHandler";
import { createRequireAuth } from "#middleware/requireAuth";
import {
  createMongoRepositories,
  type ChatRepository,
  type MessageRepository,
  type UsageRepository,
  type UserRepository,
} from "#repositories/mongoRepositories";
import { createAuthRouter } from "#routes/authRoutes";
import { createChatRouter } from "#routes/chatRoutes";
import { createPromptRouter } from "#routes/promptRoutes";
import { createAiClient, type AiClient } from "#services/aiClientService";
import { createAuthService } from "#services/authService";

export interface AppDependencies {
  config: AppConfig;
  fetchImpl?: typeof fetch;
  userRepo?: UserRepository;
  chatRepo?: ChatRepository;
  messageRepo?: MessageRepository;
  usageRepo?: UsageRepository;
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
  aiClient,
}: AppDependencies): Express {
  const app = express();

  app.use(
    cors({
      origin: config.corsOrigin,
      allowedHeaders: ["Content-Type", "Authorization"],
    })
  );
  // Protect the event loop and memory against oversized JSON payloads.
  app.use(express.json({ limit: "100kb" }));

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

  const defaultRepos =
    userRepo && chatRepo && messageRepo && usageRepo ? null : createMongoRepositories();
  const resolvedUserRepo = userRepo ?? defaultRepos!.userRepo;
  const resolvedChatRepo = chatRepo ?? defaultRepos!.chatRepo;
  const resolvedMessageRepo = messageRepo ?? defaultRepos!.messageRepo;
  const resolvedUsageRepo = usageRepo ?? defaultRepos!.usageRepo;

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
    aiClient: resolvedAiClient,
    maxMessagesPerDay: config.maxMessagesPerDay,
    maxContextMessages: config.maxContextMessages,
    defaultChatTemperature: config.llmChatTemperature,
    defaultScoreTemperature: config.llmScoreTemperature,
  });

  app.use("/api/auth", createAuthRouter(authController, requireAuth));
  app.use("/api/chats", createChatRouter(chatController, requireAuth));
  app.use("/api/prompts", createPromptRouter(resolvedAiClient, requireAuth));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
