import { Router, type RequestHandler } from "express";
import type { createAuthController } from "#controllers/authController";
import { validateBody } from "#middleware/validate";
import { loginSchema, signupSchema } from "#schemas/apiSchemas";

export function createAuthRouter(
  controller: ReturnType<typeof createAuthController>,
  requireAuth: RequestHandler,
  authLimiter: RequestHandler
): Router {
  const router = Router();

  router.post("/signup", authLimiter, validateBody(signupSchema), controller.signup);
  router.post("/login", authLimiter, validateBody(loginSchema), controller.login);
  router.post("/logout", controller.logout);
  router.get("/me", requireAuth, controller.me);

  return router;
}
