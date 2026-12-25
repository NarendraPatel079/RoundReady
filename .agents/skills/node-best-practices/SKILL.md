---
name: node-best-practices
description: >-
  Best practices and folder/workflow standards for Node.js 22+ + Express 5 +
  TypeScript ESM backend development in RoundReady. Apply whenever creating,
  refactoring, or reviewing routes, controllers, services, middleware, config,
  error handling, security, or tests under `backend/`.
---

# Node.js & Express 5 Best Practices (`backend/`)

Follow these standards alongside [js-conventions](../js-conventions/SKILL.md) (`#` subpath imports, atomic `utils/`, zero `../` imports).

## 1. Layered Folder Structure

Keep HTTP plumbing separate from business logic so every layer is small and testable:

```text
backend/src/
├── config.ts      # Env parsing & startup validation (single entry point for process.env)
├── app.ts         # createApp(deps): middleware, route mounts, error handler (no app.listen)
├── server.ts      # Thin entrypoint: loads config, connects dependencies, listens, graceful shutdown
├── routes/        # Express Router definitions mapping URL + method -> validation -> controller
├── controllers/   # Request/response translation (status codes, DTO shaping; minimal logic)
├── services/      # Business logic & external integrations (DB, AI service client)
├── middleware/    # Cross-cutting concerns (auth, rate limiting, validation, error handler)
├── schemas/       # Request/env validation schemas (e.g. Zod when introduced)
├── types/         # Shared domain & API TypeScript types
└── utils/         # Pure atomic helper functions (camelCase, one function per file)
```

- Create each subfolder only when the phase actually needs it (no empty placeholder folders).
- Whenever adding a new top-level folder under `backend/src/`, add its matching `#<folder>/*` mapping to both `backend/package.json` `"imports"` and `backend/vitest.config.ts` `resolve.alias`.
- Keep `app.ts` free of `app.listen()` and inject external dependencies (like `fetchImpl` or service clients) into `createApp(deps)` so `supertest` tests run offline and deterministically.

## 2. Express 5 & Async Handling

- **Native async error forwarding:** Express 5 automatically forwards rejected promises from `async` route handlers and middleware to error-handling middleware — no manual `try/catch` boilerplate around every route unless translating a specific error.
- **Centralized error middleware:** Register one `(err, req, res, next)` error handler **last** in `app.ts`. Map known application errors to explicit 4xx status codes; return generic 500 JSON for unexpected errors.
- **Never leak internals:** Never send stack traces, raw DB errors, secret values, or internal host details to clients in production responses.
- **404 handler:** Return consistent JSON `{ error: "Not found" }` for unmatched API routes rather than Express's default HTML page.
- **Keep Express 5 route syntax valid:** Remember Express 5 path-to-regexp changes (wildcards require named parameters like `/*splat` instead of bare `*`).

## 3. Configuration, Secrets & Runtime Safety

- Read `process.env` **only** inside `backend/src/config.ts` (never scattered across routes or services).
- Validate required env vars at startup so misconfigured deployments fail fast with clear error messages (never silently fall back to insecure defaults for secrets like JWT keys).
- Never hardcode secrets or commit `.env` files — always update `backend/.env.example` with placeholders.
- **Graceful shutdown:** In `server.ts`, handle `SIGINT`/`SIGTERM` by closing the HTTP server (and DB connections once added) before exiting cleanly.
- **Do not block the event loop:** Keep CPU-heavy work (PDF parsing, embeddings, LLM pipelines) out of the Node event loop — delegate AI workloads to `ai-service/` and avoid sync I/O (`readFileSync`, etc.) inside request handlers. (Startup config loading is fine.)

## 4. Security Essentials

- **Explicit CORS:** Restrict `cors({ origin })` to the configured `CORS_ORIGIN` (no wildcard `*` with credentials).
- **Body size limits:** Configure `express.json({ limit: "100kb" })` (or route-specific limits) instead of unbounded payloads to prevent memory exhaustion.
- **Validate all untrusted input:** Validate `req.body`, `req.params`, and `req.query` with strict schemas before calling services or databases (strip unknown fields where appropriate).
- **Per-user data isolation:** On every authenticated read, write, or delete, scope database queries by the authenticated `userId` from verified auth context — never trust a `userId` passed in the request body or query string.
- **Parameterized / safe queries:** Never build database queries or shell commands by string concatenation.
- **Auth & cookies (Phase 1+):** Hash passwords with strong slow hashing (e.g. `argon2` or `bcrypt`), store session/JWT tokens in `httpOnly`, `SameSite`, `Secure` (in production) cookies, and apply rate limits on auth and AI endpoints.
- **Security headers & proxy awareness:** Add `helmet` and configure `trust proxy` appropriately when hardening behind Render's reverse proxy (Phase 9).

## 5. External Calls (AI Service & Free-Tier Resilience)

- Always set explicit timeouts using `AbortSignal.timeout(timeoutMs)` (respecting Render free-tier cold-start latency where appropriate).
- Forward client cancellation signals when streaming so aborted requests stop downstream AI work promptly.
- Handle non-2xx responses and network errors cleanly, returning clear domain errors or degraded states rather than hanging requests.
- Keep responses consistent JSON shapes (e.g. `{ error: string }` for errors).

## 6. TypeScript 7 & ESM Conventions

- `"type": "module"` with `module: "NodeNext"` and `moduleResolution: "NodeNext"`.
- **No deprecated options:** Do not add `"esModuleInterop": true` (permanently on in TypeScript 7) or `"paths"` duplication in `tsconfig.json` (use `package.json` `"imports"`).
- Strict TypeScript everywhere: no `any`; narrow `unknown` errors explicitly.
- Keep `dev` script using `tsx watch --conditions=development src/server.ts` so `#` subpath imports resolve to `src/*.ts` in dev and `dist/*.js` in production (`node dist/server.js`).
- Comment on *why*, not *what*.

## 7. Testing & Workflow Checklist

- Co-locate unit tests next to atomic utilities (`*.test.ts`) and integration tests for routes (`app.test.ts` or `routes/*.test.ts`) using `vitest` + `supertest`.
- Test happy path, validation failure (400), auth/isolation failure (401/403/404 when applicable), and downstream failure/timeout states using mocked dependencies (never hit live paid/external APIs in unit tests).
- Before finishing any backend change, run inside `backend/` (uppercase drive letter on Windows):
  1. `npm.cmd run typecheck` (`npm run typecheck` on macOS/Linux)
  2. `npm.cmd test`
  3. `npm.cmd run build`
- Confirm both `src/` (dev via `tsx --conditions=development`) and compiled `dist/server.js` resolve any newly added `#` subpath imports.
