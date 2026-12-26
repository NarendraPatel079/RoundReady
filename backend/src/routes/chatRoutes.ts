import { Router, type RequestHandler } from "express";
import type { createChatController } from "#controllers/chatController";
import { validateBody } from "#middleware/validate";
import {
  createChatSchema,
  generateQuestionsSchema,
  regenerateSchema,
  renameChatSchema,
  resumeAgentPlanSchema,
  scoreAnswerSchema,
  sendMessageSchema,
  startAgentPlanSchema,
  toolChatSchema,
} from "#schemas/apiSchemas";

export function createChatRouter(
  controller: ReturnType<typeof createChatController>,
  requireAuth: RequestHandler
): Router {
  const router = Router();

  router.use(requireAuth);
  router.get("/", controller.listChats);
  router.post("/", validateBody(createChatSchema), controller.createChat);
  router.get("/:chatId", controller.getChat);
  router.patch("/:chatId", validateBody(renameChatSchema), controller.renameChat);
  router.delete("/:chatId", controller.deleteChat);
  router.post("/:chatId/messages/stream", validateBody(sendMessageSchema), controller.streamMessage);
  router.post("/:chatId/regenerate", validateBody(regenerateSchema), controller.regenerate);
  router.post("/:chatId/questions", validateBody(generateQuestionsSchema), controller.generateQuestions);
  router.post("/:chatId/score", validateBody(scoreAnswerSchema), controller.scoreAnswer);
  router.post("/:chatId/tools", validateBody(toolChatSchema), controller.runToolChat);
  router.post("/:chatId/agent/plan", validateBody(startAgentPlanSchema), controller.startAgentPlan);
  router.post("/:chatId/agent/resume", validateBody(resumeAgentPlanSchema), controller.resumeAgentPlan);

  return router;
}
