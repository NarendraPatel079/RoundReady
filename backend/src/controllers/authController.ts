import type { Request, Response } from "express";
import type { UsageRepository } from "#repositories/mongoRepositories";
import type { AuthService } from "#services/authService";
import { getUtcDateKey } from "#utils/getUtcDateKey";
import { HttpError } from "#utils/httpError";

export function createAuthController(deps: {
  authService: AuthService;
  usageRepo: UsageRepository;
  maxMessagesPerDay: number;
}) {
  return {
    async signup(req: Request, res: Response): Promise<void> {
      const result = await deps.authService.signup(req.body);
      const dateKey = getUtcDateKey();
      const usedToday = await deps.usageRepo.getCount(result.user.id, dateKey);
      res.status(201).json({
        ...result,
        usage: { usedToday, limitPerDay: deps.maxMessagesPerDay, dateKey },
      });
    },

    async login(req: Request, res: Response): Promise<void> {
      const result = await deps.authService.login(req.body);
      const dateKey = getUtcDateKey();
      const usedToday = await deps.usageRepo.getCount(result.user.id, dateKey);
      res.json({
        ...result,
        usage: { usedToday, limitPerDay: deps.maxMessagesPerDay, dateKey },
      });
    },

    async logout(_req: Request, res: Response): Promise<void> {
      res.json({ status: "ok" });
    },

    async me(req: Request, res: Response): Promise<void> {
      if (!req.user) {
        throw new HttpError(401, "Authentication required", "unauthorized");
      }
      const user = await deps.authService.getProfile(req.user.id);
      const dateKey = getUtcDateKey();
      const usedToday = await deps.usageRepo.getCount(user.id, dateKey);
      res.json({
        user,
        usage: { usedToday, limitPerDay: deps.maxMessagesPerDay, dateKey },
      });
    },
  };
}
