import "dotenv/config";
import { loadAppMetadata } from "#utils/loadAppMetadata";
import { parsePositiveInt } from "#utils/parsePositiveInt";

export interface AppConfig {
  port: number;
  nodeEnv: string;
  appName: string;
  appVersion: string;
  corsOrigin: string;
  aiServiceUrl: string;
  aiServiceTimeoutMs: number;
  internalApiKey: string;
  mongodbUri: string;
  jwtSecret: string;
  jwtExpiresIn: string;
  maxMessagesPerDay: number;
  maxContextMessages: number;
  llmChatTemperature: number;
  llmScoreTemperature: number;
  maxFileSizeMb: number;
  maxFilesPerUser: number;
  ragTopK: number;
  ragMinScore: number;
  vectorIndexName: string;
  trustProxy: boolean;
  rateLimitEnabled: boolean;
}

function parseBoundedFloat(
  value: string | undefined,
  fallback: number,
  min: number,
  max: number
): number {
  const parsed = Number.parseFloat(value ?? "");
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) {
    return fallback;
  }
  return parsed;
}

export function loadConfig(): AppConfig {
  const metadata = loadAppMetadata();
  const nodeEnv = process.env.NODE_ENV ?? "development";
  const aiServiceUrl = (process.env.AI_SERVICE_URL ?? "http://localhost:8102").replace(/\/+$/, "");
  const mongodbUri = process.env.MONGODB_URI ?? "";
  const jwtSecret = process.env.JWT_SECRET ?? "";
  const internalApiKey = process.env.INTERNAL_API_KEY ?? "";

  if (nodeEnv === "production") {
    const missing: string[] = [];
    if (!mongodbUri) missing.push("MONGODB_URI");
    if (jwtSecret.length < 32) missing.push("JWT_SECRET (>=32 chars)");
    if (!internalApiKey) missing.push("INTERNAL_API_KEY");
    if (missing.length > 0) {
      throw new Error(`Missing required production environment variables: ${missing.join(", ")}`);
    }
  }

  return {
    port: parsePositiveInt(process.env.PORT, 8101),
    nodeEnv,
    appName: metadata.name,
    appVersion: metadata.version,
    corsOrigin: (process.env.CORS_ORIGIN ?? "http://localhost:8100").replace(/\/+$/, ""),
    aiServiceUrl,
    aiServiceTimeoutMs: parsePositiveInt(process.env.AI_SERVICE_TIMEOUT_MS, 65000),
    internalApiKey,
    mongodbUri,
    jwtSecret: jwtSecret || "dev-only-insecure-secret-change-me-32chars",
    jwtExpiresIn: process.env.JWT_EXPIRES_IN ?? "7d",
    maxMessagesPerDay: parsePositiveInt(process.env.MAX_MESSAGES_PER_DAY, 30),
    maxContextMessages: parsePositiveInt(process.env.MAX_CONTEXT_MESSAGES, 12),
    llmChatTemperature: parseBoundedFloat(process.env.LLM_CHAT_TEMPERATURE, 0.7, 0, 1.5),
    llmScoreTemperature: parseBoundedFloat(process.env.LLM_SCORE_TEMPERATURE, 0.2, 0, 1.5),
    maxFileSizeMb: parsePositiveInt(process.env.MAX_FILE_SIZE_MB, 5),
    maxFilesPerUser: parsePositiveInt(process.env.MAX_FILES_PER_USER, 10),
    ragTopK: parsePositiveInt(process.env.RAG_TOP_K, 5),
    ragMinScore: parseBoundedFloat(process.env.RAG_MIN_SCORE, 0.55, 0, 1),
    vectorIndexName: process.env.VECTOR_INDEX_NAME ?? "vector_index",
    trustProxy: process.env.TRUST_PROXY === "true" || nodeEnv === "production",
    rateLimitEnabled:
      process.env.RATE_LIMIT_ENABLED !== undefined
        ? process.env.RATE_LIMIT_ENABLED === "true"
        : nodeEnv !== "test",
  };
}
