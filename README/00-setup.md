# Phase 0 — Setup, Health Checks, CI & First Deployment

## What it is
Phase 0 creates the foundation of **RoundReady**: one Git repository (a **monorepo**) holding three independent services (`frontend/`, `backend/`, `ai-service/`), a shared root config (`app.config.json`), health check endpoints, automated tests, GitHub Actions CI, and a Render Blueprint (`render.yaml`) to deploy all three services on free tiers with no credit card required.

## Why it is used here
- **Separation of concerns:** React (`frontend/`) owns UI, Express 5 (`backend/`) owns auth, business logic, and database access, and FastAPI (`ai-service/`) owns LLM/RAG/agent/MCP workloads where the Python ecosystem is strongest.
- **Single source of truth:** `app.config.json` stores the app name (`RoundReady`) and version (`0.1.0`) in one place so renaming or bumping versions updates all three services together.
- **Fail-fast safety nets:** Health checks tell Render whether a service booted properly; CI runs typecheck, tests, and builds on every push/PR so regressions get caught before deployment.
- **Free hosting awareness:** Render free web services sleep after 15 minutes idle and wipe local disk on restart/redeploy. Designing around that from day one prevents painful rewrites later.

## Architecture & Flow Diagram

```mermaid
flowchart LR
    U[Browser] --> F["frontend/ (React + Vite)<br/>Port 8100 local · Render Static Site"]
    F -->|"GET /api/health"| B["backend/ (Express 5 + TS)<br/>Port 8101 local · Render Free Web Service"]
    B -->|"GET /health"| A["ai-service/ (Python + FastAPI)<br/>Port 8102 local · Render Free Web Service"]
    CFG["app.config.json<br/>(name, version)"] -.-> F
    CFG -.-> B
    CFG -.-> A
    GH["GitHub Actions CI<br/>(.github/workflows/ci.yml)"] -.->|"typecheck, test, build"| F
    GH -.->|"typecheck, test, build"| B
    GH -.->|"pytest"| A
```

## How the Code Works

### Root files
- [`app.config.json`](../app.config.json) — Centralized `{ "name": "RoundReady", "version": "0.1.0" }` read by all three services.
- [`.gitignore`](../.gitignore) — Excludes `node_modules/`, `.venv/`, `dist/`, `__pycache__/`, and `.env` files while keeping `.env.example` committed.
- [`.env.example`](../.env.example) — Documents the custom local port series (`8100`, `8101`, `8102`) and service URLs.
- [`render.yaml`](../render.yaml) — Render Blueprint deploying `roundready-ai` (Python Free), `roundready-backend` (Node Free), and `roundready-frontend` (Static Site with SPA rewrite `/* -> /index.html`). Uses `buildFilter.paths` so changing `app.config.json` triggers redeploys of all three services.
- [`.github/workflows/ci.yml`](../.github/workflows/ci.yml) — Runs three parallel jobs (`frontend`, `backend`, `ai-service`) on every push to `main` and every pull request.
- [`databricks/.gitkeep`](../databricks/.gitkeep) — Placeholder for Phase 8 (strictly separate from the live app).

### AI Service (`ai-service/`) — Python + FastAPI
- [`ai-service/app/config.py`](../ai-service/app/config.py) — Loads `PORT` (default `8102`) and `ENVIRONMENT` via `pydantic-settings`, and reads `../app.config.json` for `app_name` and `app_version`.
- [`ai-service/app/main.py`](../ai-service/app/main.py) — Exposes `GET /health` returning `{ status, service, appName, version, environment }`.
- [`ai-service/tests/test_health.py`](../ai-service/tests/test_health.py) — Uses FastAPI's `TestClient` to assert HTTP `200` and the exact JSON payload.
- [`ai-service/pytest.ini`](../ai-service/pytest.ini) — Sets `pythonpath = .` so `pytest` finds `app`.

### Backend (`backend/`) — Node.js + Express 5 + TypeScript
- [`backend/src/config.ts`](../backend/src/config.ts) — Loads env vars (`PORT` default `8101`, `CORS_ORIGIN`, `AI_SERVICE_URL`, `AI_SERVICE_TIMEOUT_MS`) using atomic helpers imported via Node subpath imports (`#utils/loadAppMetadata`, `#utils/parsePositiveInt`).
- [`backend/src/utils/`](../backend/src/utils/) — Atomic helper folder (one focused function per file): `loadAppMetadata.ts` (reads centralized `app.config.json`) and `parsePositiveInt.ts` (plus `parsePositiveInt.test.ts`).
- [`backend/package.json`](../backend/package.json) & [`backend/vitest.config.ts`](../backend/vitest.config.ts) — Defines native Node.js subpath imports (`#config`, `#app`, `#utils/*`) with `"development"` pointing to `./src/*` and `"default"` pointing to `./dist/*`, mirrored in Vitest aliases so zero `../` imports are used.
- [`backend/src/app.ts`](../backend/src/app.ts) — Exports `createApp({ config, fetchImpl })` so tests can inject a mock `fetch` without opening a port:
  - `GET /health` — **Liveness check** for Render (independent of `ai-service`).
  - `GET /api/health` — **Connectivity check** calling `${AI_SERVICE_URL}/health` with `AbortSignal.timeout`. Returns HTTP `200` with `status: "ok"` when reachable or `status: "degraded"` when down/sleeping (no stack traces leaked).
- [`backend/src/server.ts`](../backend/src/server.ts) — Starts the Express 5 server on `config.port`.
- [`backend/src/app.test.ts`](../backend/src/app.test.ts) — `vitest` + `supertest` tests covering healthy, non-200, and unreachable AI service states.

### Frontend (`frontend/`) — React + Vite + TypeScript + Tailwind CSS v4
- [`frontend/vite.config.ts`](../frontend/vite.config.ts) — Runs dev/preview on port `8100`, enables `@tailwindcss/vite`, configures `@/` (`src/`) and `@app-config` (`../app.config.json`) aliases (zero `../` imports in `src/`), allows Vite dev server to read `../app.config.json`, and injects `appConfig.name` into `<title>` in `index.html`.
- [`frontend/src/index.css`](../frontend/src/index.css) — Imports Tailwind CSS v4 (`@import "tailwindcss";`); no standard component CSS files are used.
- [`frontend/src/utils/`](../frontend/src/utils/) — Atomic helper folder (one focused function per file): `normalizeBaseUrl.ts` (plus `normalizeBaseUrl.test.ts`) and `getErrorMessage.ts`.
- [`frontend/src/config.ts`](../frontend/src/config.ts) — Re-exports `APP_NAME`, `APP_VERSION` from `@app-config`, and normalized `API_BASE_URL` from `VITE_API_BASE_URL`.
- [`frontend/src/api/health.ts`](../frontend/src/api/health.ts) — Typed `fetchSystemHealth` client for `GET /api/health`.
- [`frontend/src/App.tsx`](../frontend/src/App.tsx) — Minimal responsive status page styled with Tailwind CSS utility classes (including dark mode via `dark:`), showing Backend API and AI Service health, latency, version, and a manual **Re-check** button.
- [`frontend/src/App.test.tsx`](../frontend/src/App.test.tsx) — `vitest` + Testing Library tests for healthy, degraded, and unreachable states.

> **Production port note:** Render automatically injects `PORT` for Web Services at runtime, so the custom `8100`/`8101`/`8102` series applies to local development.

## How to Run and Test

> **Windows PowerShell:** Use `npm.cmd` instead of `npm` if script execution policy blocks `npm.ps1` (macOS/Linux users can run plain `npm`).

### 1. Automated tests & builds
```powershell
# AI Service
cd ai-service
python -m venv .venv
.\.venv\Scripts\python -m pip install -r requirements.txt
.\.venv\Scripts\pytest

# Backend (from repo root)
cd ..\backend
npm.cmd install
npm.cmd run typecheck
npm.cmd test
npm.cmd run build

# Frontend (from repo root)
cd ..\frontend
npm.cmd install
npm.cmd run typecheck
npm.cmd test
npm.cmd run build
```

*(macOS/Linux: replace `.\.venv\Scripts\` with `.venv/bin/` and `npm.cmd` with `npm`.)*

### 2. Run all three services locally (3 terminals)
- **Terminal 1 — AI Service (`8102`):**
  ```powershell
  cd ai-service
  .\.venv\Scripts\uvicorn app.main:app --reload --port 8102
  ```
- **Terminal 2 — Backend (`8101`):**
  ```powershell
  cd backend
  npm.cmd run dev
  ```
- **Terminal 3 — Frontend (`8100`):**
  ```powershell
  cd frontend
  npm.cmd run dev
  ```

Open `http://localhost:8100`.
- **Expected result:** Heading reads **RoundReady**, and both **Backend API** and **AI Service** show green **Healthy** badges with `v0.1.0` and latency numbers.

### 3. Deliberate break-and-observe exercise
1. Stop the AI Service (press `Ctrl+C` in Terminal 1).
2. Click **Re-check** on `http://localhost:8100` (or open `http://localhost:8101/api/health`).
3. **Expected result:** The backend stays up (`HTTP 200`) and reports `"status": "degraded"` with `aiService.status: "unreachable"` and `"Unable to reach AI service"`. The UI displays **Degraded** (Backend API) and **Unreachable** (AI Service) without crashing.
4. Restart Terminal 1 and click **Re-check** to watch both return to **Healthy**.

### 4. First live deployment (Render Blueprint)
1. Create a new empty repository on GitHub and push `main`.
2. In Render Dashboard, go to **New → Blueprint**, connect the repo (Render reads `render.yaml`), and deploy.
3. Once Render creates the three URLs, set the three `sync: false` environment variables:
   - `roundready-backend` → `AI_SERVICE_URL` = `https://<your-ai-service>.onrender.com`
   - `roundready-backend` → `CORS_ORIGIN` = `https://<your-frontend>.onrender.com`
   - `roundready-frontend` → `VITE_API_BASE_URL` = `https://<your-backend>.onrender.com`
4. Trigger a manual redeploy of `roundready-frontend` (Vite bakes `VITE_*` vars at build time) and `roundready-backend`, then open the live frontend URL.
   *(Tip: first load after idle may take 30–60s while Render wakes the free services.)*

## Common Errors
- **PowerShell blocks `npm` (`PSSecurityException`):** Use `npm.cmd`, or run `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` once in your terminal.
- **CORS error in browser console:** `CORS_ORIGIN` in `backend/.env` (or Render) does not match the exact frontend origin (scheme + host + port, **no trailing slash**).
- **AI service shows timed out on Render:** Free services take 30–60s to wake after 15 minutes idle. `render.yaml` sets `AI_SERVICE_TIMEOUT_MS=65000` to cover cold starts; click **Re-check** once after waking.
- **`VITE_API_BASE_URL` change does not take effect on Render:** Static sites bake `VITE_*` variables during `npm run build`, so you must redeploy `roundready-frontend` after changing it.
- **Render free-tier limits hit:** Free Hobby workspace shares **750 instance hours/month** (Web Services only; Static Sites do not count) and **5 GB/month outbound bandwidth**. Services pause instead of billing if no card is on file.

## Trade-offs
| Decision | Upside | Downside |
| :--- | :--- | :--- |
| **Monorepo vs polyrepo** | One Git history, atomic cross-service changes, shared `app.config.json` | Requires `rootDir` + `buildFilter` in deployment config |
| **All-Render vs Vercel + Render** | One dashboard, one `render.yaml` Blueprint, zero extra accounts | 5 GB/month shared bandwidth on Render Hobby vs 100 GB on Vercel Hobby |
| **Express 5 + FastAPI split** | Node for familiar web/auth API; Python for AI/RAG/LangGraph/MCP ecosystem | Two backend services to deploy and monitor; extra network hop |
| **Degraded HTTP 200 on `/api/health`** | UI shows clear partial status during cold starts instead of failing hard | External uptime monitors checking only status code must check the JSON body or call `/health` on each service directly |

## Interview Questions
1. **Why separate liveness (`/health`) from dependency checks (`/api/health`)?**
   If `/health` failed whenever `ai-service` slept or restarted, the host would think the backend itself crashed and keep restarting it unnecessarily. Separating them lets Render monitor each service independently while the UI shows full chain status.
2. **What is the difference between a monorepo and a polyrepo, and what risk does a monorepo add in CI/CD?**
   A monorepo keeps multiple services in one repository for easier atomic changes and shared config; the risk is triggering unnecessary builds/deploys for untouched services unless you configure path filters (`buildFilter`).
3. **Why are `.env` files excluded from Git while `.env.example` is committed?**
   `.env` holds environment-specific values and secrets that must never leak into version history. `.env.example` documents the required keys with safe placeholders so teammates (and future you) know how to configure the app.
4. **Why must `VITE_API_BASE_URL` trigger a frontend rebuild when changed?**
   Vite compiles static JavaScript bundles and statically replaces `import.meta.env.VITE_*` references at build time — there is no Node runtime reading env vars when a static site serves files from a CDN.
5. **What is a cold start on serverless or free PaaS hosting, and how do you design around it?**
   After an idle period, the host scales the container down to zero; the next request waits 30–60s while it boots and loads code. You design around it with generous timeouts, clear loading states, and retry/re-check controls.
6. **What does "ephemeral filesystem" mean for our architecture?**
   Files written to local container disk vanish on every restart, sleep, or redeploy. Any persistent user data or uploads must go to external storage (like MongoDB Atlas) instead of local disk.
7. **Why inject `fetchImpl` into `createApp()` in the backend?**
   Dependency injection makes unit/integration tests fast, deterministic, and offline — we can test healthy, 503, and network-failure scenarios with `vi.fn()` instead of needing a live Python server.
8. **Why do you need an SPA rewrite (`/* -> /index.html`) on a static site host?**
   Client-side routes (like `/chat/123`) do not exist as physical files on the CDN. Without the rewrite rule, refreshing that URL returns a `404` instead of loading React to handle the route.

## Official Doc Links
- [Render Blueprints (`render.yaml`)](https://render.com/docs/blueprint-spec)
- [Render Free Tier & Spin-Down](https://render.com/docs/free)
- [Render Static Sites & Rewrites](https://render.com/docs/static-sites)
- [Render Monorepo Support & Build Filters](https://render.com/docs/monorepo-support)
- [GitHub Actions Documentation](https://docs.github.com/en/actions)
- [Express 5 Documentation](https://expressjs.com/en/5x/api.html)
- [FastAPI Documentation](https://fastapi.tiangolo.com/)
- [Vite Documentation](https://vite.dev/guide/)
- [Tailwind CSS v4 Vite Guide](https://tailwindcss.com/docs/installation/using-vite)
- [Node.js Subpath Imports](https://nodejs.org/api/packages.html#subpath-imports)
- [React Documentation](https://react.dev/)

*Last updated: 2026-12-26*

## Change history
- `2026-12-26` (Phase 9): Added `TRUST_PROXY`, `RATE_LIMIT_ENABLED`, `EMBEDDING_CACHE_*`, and static response security headers to `render.yaml` and `.env.example` (see [09-production-hardening.md](./09-production-hardening.md)).
- `2026-12-26` (Phase 7): Added `python -m scripts.run_evals --mode local` regression gate to `.github/workflows/ci.yml` and added `RAG_MIN_EVAL_SCORE`/`AGENT_MIN_EVAL_SCORE` placeholders to `.env.example` (see [07-evaluation.md](./07-evaluation.md)).
- `2026-12-26` (Phase 6): Added `AGENT_MAX_STEPS=8` and `AGENT_MAX_RETRIES=2` placeholders to `.env.example` and `render.yaml` for LangGraph agent guardrails (see [06-langgraph-agent.md](./06-langgraph-agent.md)).
- `2026-12-26` (Phase 4): Added `MAX_TOOL_STEPS=3` placeholder to `.env.example` and `render.yaml` for LangChain tool-calling loop protection (see [04-langchain-tools.md](./04-langchain-tools.md)).
- `2026-12-26` (Phase 3): Added RAG/embedding env var placeholders (`EMBEDDING_*`, `RAG_*`, `MAX_FILE_*`, `VECTOR_INDEX_NAME`) to `.env.example` and `render.yaml` (see [03-rag.md](./03-rag.md)).
- `2026-12-25` (Phase 2): Added `PROMPT_REGISTRY_SOURCE` (`local` | `remote`), `PROMPT_VERSION_REF`, `PROMPT_CACHE_TTL_SECONDS`, and LangSmith tracing placeholders to `.env.example` and `render.yaml` (see [02-prompts-tracing.md](./02-prompts-tracing.md)).
- `2026-12-25` (Phase 1): Extended `render.yaml`, `.env.example`, and all three services for auth, MongoDB Atlas M0, Gemini (`google-genai`), internal service key (`X-Internal-Key`), and streaming chat (see [01-llm-basics.md](./01-llm-basics.md)). Replaced the Phase 0 status page at `/` with the auth gate and chat workspace (`GET /health` and `GET /api/health` remain unchanged).
- `2026-12-24` (Phase 0 conventions update): Switched frontend styling to Tailwind CSS v4 (`@tailwindcss/vite`, removed `App.css`), added path alias imports (`#` subpath imports in `backend/`, `@/` and `@app-config` in `frontend/`), extracted atomic `utils/` folders in both services with unit tests, and added `.agents/skills/js-conventions/SKILL.md`.
- `2026-12-24` (Phase 0): Initial guide covering monorepo structure, centralized `app.config.json`, custom port series (`8100`/`8101`/`8102`), Express 5 + FastAPI + React health checks, GitHub Actions CI, and all-Render Blueprint deployment.

