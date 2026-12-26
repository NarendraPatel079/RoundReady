import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { createApp } from "#app";
import type { AppConfig } from "#config";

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

describe("health endpoints", () => {
  it("GET /health returns ok and centralized app metadata", async () => {
    const app = createApp({ config: testConfig });

    const res = await request(app).get("/health");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      status: "ok",
      service: "backend",
      appName: "RoundReady",
      version: "0.1.0",
      environment: "test",
    });
  });

  it("GET /api/health returns ok when ai-service is healthy", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ status: "ok", version: "0.1.0" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );
    const app = createApp({ config: testConfig, fetchImpl: fetchMock });

    const res = await request(app).get("/api/health");

    expect(res.status).toBe(200);
    expect(res.body.status).toBe("ok");
    expect(res.body.aiService.status).toBe("ok");
    expect(res.body.aiService.version).toBe("0.1.0");
    expect(typeof res.body.aiService.latencyMs).toBe("number");
    expect(fetchMock).toHaveBeenCalledWith(
      "http://localhost:8102/health",
      expect.objectContaining({ signal: expect.any(AbortSignal) })
    );
  });

  it("GET /api/health returns degraded when ai-service responds non-200", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response("Service Unavailable", { status: 503 })
    );
    const app = createApp({ config: testConfig, fetchImpl: fetchMock });

    const res = await request(app).get("/api/health");

    expect(res.status).toBe(200);
    expect(res.body.status).toBe("degraded");
    expect(res.body.aiService.status).toBe("unreachable");
    expect(res.body.aiService.error).toContain("503");
  });

  it("GET /api/health returns degraded when ai-service is unreachable", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockRejectedValue(new TypeError("fetch failed"));
    const app = createApp({ config: testConfig, fetchImpl: fetchMock });

    const res = await request(app).get("/api/health");

    expect(res.status).toBe(200);
    expect(res.body.status).toBe("degraded");
    expect(res.body.aiService.status).toBe("unreachable");
    expect(res.body.aiService.error).toBe("Unable to reach AI service");
  });
});
