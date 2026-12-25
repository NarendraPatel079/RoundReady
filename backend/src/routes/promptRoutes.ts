import { Router, type RequestHandler } from "express";
import type { AiClient } from "#services/aiClientService";

export function createPromptRouter(aiClient: AiClient, requireAuth: RequestHandler): Router {
  const router = Router();

  router.use(requireAuth);
  router.get("/", async (_req, res) => {
    res.json(await aiClient.listPrompts());
  });
  router.post("/refresh", async (_req, res) => {
    res.json(await aiClient.refreshPrompts());
  });

  return router;
}
