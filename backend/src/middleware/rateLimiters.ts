import type { RequestHandler } from "express";
import { rateLimit } from "express-rate-limit";

export interface RateLimiterSet {
  apiLimiter: RequestHandler;
  authLimiter: RequestHandler;
  uploadLimiter: RequestHandler;
}

const noopLimiter: RequestHandler = (_req, _res, next) => next();

export function createRateLimiters(options: {
  enabled: boolean;
  apiLimit?: number;
  authLimit?: number;
  uploadLimit?: number;
  windowMs?: number;
}): RateLimiterSet {
  if (!options.enabled) {
    return {
      apiLimiter: noopLimiter,
      authLimiter: noopLimiter,
      uploadLimiter: noopLimiter,
    };
  }

  const windowMs = options.windowMs ?? 15 * 60 * 1000;

  const makeLimiter = (limit: number, customWindowMs: number, message: string) =>
    rateLimit({
      windowMs: customWindowMs,
      limit,
      standardHeaders: "draft-8",
      legacyHeaders: false,
      message: {
        error: message,
        code: "rate_limited",
      },
    });

  return {
    apiLimiter: makeLimiter(
      options.apiLimit ?? 120,
      windowMs,
      "Too many API requests. Please slow down and try again shortly."
    ),
    authLimiter: makeLimiter(
      options.authLimit ?? 10,
      windowMs,
      "Too many authentication attempts. Please wait 15 minutes and try again."
    ),
    uploadLimiter: makeLimiter(
      options.uploadLimit ?? 15,
      60 * 60 * 1000,
      "Upload rate limit reached. Please try again later."
    ),
  };
}
