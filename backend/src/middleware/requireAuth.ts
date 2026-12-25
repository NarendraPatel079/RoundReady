import type { NextFunction, Request, Response } from "express";
import { jwtVerify } from "jose";
import { HttpError } from "#utils/httpError";

export interface AuthenticatedUser {
  id: string;
  email: string;
  name: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
    }
  }
}

export function createRequireAuth(jwtSecret: string) {
  const secretBytes = new TextEncoder().encode(jwtSecret);

  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      next(new HttpError(401, "Authentication required", "unauthorized"));
      return;
    }

    const token = authHeader.slice("Bearer ".length).trim();
    if (!token) {
      next(new HttpError(401, "Authentication required", "unauthorized"));
      return;
    }

    try {
      const { payload } = await jwtVerify(token, secretBytes);
      if (
        typeof payload.sub !== "string" ||
        typeof payload.email !== "string" ||
        typeof payload.name !== "string"
      ) {
        next(new HttpError(401, "Invalid token", "unauthorized"));
        return;
      }

      req.user = {
        id: payload.sub,
        email: payload.email,
        name: payload.name,
      };
      next();
    } catch {
      next(new HttpError(401, "Invalid or expired token", "unauthorized"));
    }
  };
}
