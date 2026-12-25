import type { NextFunction, Request, Response } from "express";
import type { z } from "zod";
import { HttpError } from "#utils/httpError";

export function validateBody<T extends z.ZodType>(schema: T) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0]?.message ?? "Invalid request body";
      next(new HttpError(400, firstIssue, "validation_error"));
      return;
    }
    req.body = parsed.data;
    next();
  };
}
