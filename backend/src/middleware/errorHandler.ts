import type { NextFunction, Request, Response } from "express";
import multer from "multer";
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
  if (err instanceof multer.MulterError) {
    if (err.code === "LIMIT_FILE_SIZE") {
      res.status(413).json({
        error: "File exceeds the maximum allowed size.",
        code: "file_too_large",
      });
      return;
    }
    res.status(400).json({ error: `Upload error: ${err.message}`, code: "upload_error" });
    return;
  }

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
