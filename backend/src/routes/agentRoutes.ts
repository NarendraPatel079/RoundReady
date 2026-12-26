import { Router, type RequestHandler } from "express";
import type {
  StudyPlanRepository,
  WeakTopicRepository,
} from "#repositories/mongoRepositories";

export function createAgentRouter(
  deps: {
    studyPlanRepo: StudyPlanRepository;
    weakTopicRepo: WeakTopicRepository;
  },
  requireAuth: RequestHandler
): Router {
  const router = Router();

  router.use(requireAuth);
  router.get("/memory", async (req, res) => {
    const userId = req.user!.id;
    const [studyPlan, weakTopics] = await Promise.all([
      deps.studyPlanRepo.getByUser(userId),
      deps.weakTopicRepo.listByUser(userId),
    ]);
    res.json({ studyPlan, weakTopics });
  });

  return router;
}
