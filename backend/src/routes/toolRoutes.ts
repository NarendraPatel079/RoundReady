import { Router, type RequestHandler } from "express";
import { validateBody } from "#middleware/validate";
import { invokeToolSchema } from "#schemas/apiSchemas";
import type { AiClient } from "#services/aiClientService";

export function createToolRouter(aiClient: AiClient, requireAuth: RequestHandler): Router {
  const router = Router();

  router.use(requireAuth);
  router.get("/", async (_req, res) => {
    res.json(await aiClient.listTools());
  });
  router.post("/invoke", validateBody(invokeToolSchema), async (req, res) => {
    const body = req.body as { name: string; args: Record<string, unknown> };
    res.json(await aiClient.invokeTool(body));
  });

  return router;
}
