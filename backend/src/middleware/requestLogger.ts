import crypto from "node:crypto";
import type { NextFunction, Request, Response } from "express";

const SAFE_REQUEST_ID_RE = /^[a-zA-Z0-9._-]{8,64}$/;

export function createRequestLogger(options: { enabled: boolean }) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const incoming = req.header("x-request-id");
    const requestId =
      incoming && SAFE_REQUEST_ID_RE.test(incoming) ? incoming : crypto.randomUUID();
    res.setHeader("X-Request-Id", requestId);

    if (!options.enabled) {
      next();
      return;
    }

    const start = performance.now();
    res.on("finish", () => {
      // Never log Authorization headers, passwords, file bytes, or raw chat messages.
      const entry = {
        level: res.statusCode >= 500 ? "error" : res.statusCode >= 400 ? "warn" : "info",
        requestId,
        method: req.method,
        path: req.path,
        status: res.statusCode,
        durationMs: Math.round(performance.now() - start),
        ...(req.user?.id ? { userId: req.user.id } : {}),
      };
      console.log(JSON.stringify(entry));
    });

    next();
  };
}
