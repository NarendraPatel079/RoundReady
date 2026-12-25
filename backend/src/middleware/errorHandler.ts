import type { NextFunction, Request, Response } from "express";
import { HttpError } from "#utils/httpError";

export function notFoundHandler(_req: Request, res: Response): void {
  res.status(404).json({ error: "Not found" });
}

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  if (err instanceof HttpError) {
    res.status(err.statusCode).json({
      error: err.message,
      ...(err.code ? { code: err.code } : {}),
    });
    return;
  }

  console.error("Unhandled backend error:", err instanceof Error ? err.message : err);
  res.status(500).json({ error: "Internal server error" });
}
