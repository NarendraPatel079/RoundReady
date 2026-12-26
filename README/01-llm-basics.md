# Phase 1 — LLM Basics, Auth & Streaming Chat

## What it is
Phase 1 turns **RoundReady** into a real authenticated AI Interview Coach powered by **Google Gemini** (`google-genai` SDK) behind a swappable `LLMProvider` interface, **MongoDB Atlas M0** persistence with strict per-user isolation, and a modern responsive **streaming chat UI** with in-chat structured interview coaching (question generation and answer scoring).

Core Gen AI concepts implemented here:
- **Tokens:** Sub-word chunks counted for limits, context sizing, and displayed per reply.
- **Context window:** Sliding window of the last `MAX_CONTEXT_MESSAGES` (`12`) turns sent with each request so follow-ups keep context without exploding token usage.
- **Temperature:** `0.0–1.5` slider (`0.7` default for coaching chat, `0.2` default for repeatable structured scoring/questions).
- **System prompts:** Centralized role/behavior instructions in `ai-service/app/prompts.py`.
- **Structured output:** Pydantic-enforced JSON schemas (`InterviewQuestionSet`, `AnswerEvaluation`) rendered as clean React cards instead of fragile text parsing.
- **Streaming (SSE):** `text/event-stream` forwarded from FastAPI → Express 5 → React with `AbortController` **Stop** support.

## Why it is used here
- **Swappable LLM provider:** Putting Gemini behind `LLMProvider` (`Protocol`) lets us swap models or providers (or run `MockLLMProvider` offline in tests) without changing route handlers or frontend code.
- **Internal key boundary:** Protecting `ai-service` `/v1/*` routes with `X-Internal-Key` prevents public callers from bypassing Express auth/quotas and draining your Gemini free-tier quota.
- **Per-user data isolation & daily quota:** Every MongoDB query filters by authenticated `userId`, and `DailyUsage` uses an atomic conditional increment (`$lt: limit`) so concurrent tabs can't bypass `MAX_MESSAGES_PER_DAY`.
- **Bearer token auth for Render cross-site hosting:** Because Render Static Sites do not proxy `/api/*` to external services, `frontend` and `backend` live on separate `*.onrender.com` sites. Using `Authorization: Bearer <token>` stored in `sessionStorage` works in **every** browser (including Safari/mobile) without third-party cookie blocking.

## Architecture & Flow Diagram

```mermaid
flowchart LR
    U["Browser (React 19 + Tailwind v4)<br/>Port 8100"] -->|"REST + SSE<br/>Authorization: Bearer JWT"| B["backend/ (Express 5 + TS 7)<br/>Port 8101"]
    B -->|"Mongoose (userId-scoped)"| DB[("MongoDB Atlas M0<br/>Users, Chats, Messages, DailyUsage")]
    B -->|"POST /v1/chat/stream<br/>POST /v1/interview/*<br/>(X-Internal-Key)"| A["ai-service/ (FastAPI)<br/>Port 8102"]
    A --> P["LLMProvider Protocol<br/>(app/llm/base.py)"]
    P --> G["GeminiProvider<br/>(google-genai SDK)"]
    P -.-> M["MockLLMProvider<br/>(offline tests & mock mode)"]
```

## How the Code Works

### AI Service (`ai-service/`)
- [`ai-service/app/config.py`](../ai-service/app/config.py) — Typed settings (`LLM_PROVIDER`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `INTERNAL_API_KEY`, `DEFAULT_TEMPERATURE`, `DEFAULT_MAX_OUTPUT_TOKENS`).
- [`ai-service/app/schemas.py`](../ai-service/app/schemas.py) — Pydantic request/response schemas (`ChatStreamRequest`, `InterviewQuestionSet`, `AnswerEvaluation`, `TokenCountResponse`).
- [`ai-service/app/prompts/`](../ai-service/app/prompts/) — Replaced the original single `prompts.py` module with a versioned prompt registry package (`local_prompts.json` + `registry.py`) in Phase 2 (see [02-prompts-tracing.md](./02-prompts-tracing.md)).
- [`ai-service/app/llm/base.py`](../ai-service/app/llm/base.py) — `LLMProvider` Protocol + `LLMQuotaError` / `LLMProviderError`.
- [`ai-service/app/llm/gemini.py`](../ai-service/app/llm/gemini.py) — Official `google-genai` client running streaming & token counting in worker threads so FastAPI's event loop stays responsive; enforces JSON schemas via `response_mime_type="application/json"` and `response_schema`; maps HTTP `429` cleanly.
- [`ai-service/app/llm/mock.py`](../ai-service/app/llm/mock.py) & [`factory.py`](../ai-service/app/llm/factory.py) — Offline deterministic provider for `pytest` and `LLM_PROVIDER=mock`.
- [`ai-service/app/main.py`](../ai-service/app/main.py) — Public `GET /health` + `X-Internal-Key`-protected `/v1/chat/stream` (SSE), `/v1/interview/questions`, `/v1/interview/score`, `/v1/tokens/count`.
- [`ai-service/tests/test_ai_endpoints.py`](../ai-service/tests/test_ai_endpoints.py) — Verifies auth rejection (`401`), SSE events, structured schemas, and token counting.

### Backend (`backend/`)
- [`backend/src/config.ts`](../backend/src/config.ts) — Single entry point for `process.env`; fails fast in production if `MONGODB_URI`, `JWT_SECRET` (≥ 32 chars), or `INTERNAL_API_KEY` is missing.
- [`backend/src/models/`](../backend/src/models/) — Mongoose 9 models: `userModel.ts`, `chatModel.ts`, `messageModel.ts`, `dailyUsageModel.ts` (unique `{ userId, dateKey }` index).
- [`backend/src/repositories/mongoRepositories.ts`](../backend/src/repositories/mongoRepositories.ts) — `userId`-scoped CRUD + atomic `tryConsume`/`refund` daily quota enforcement.
- [`backend/src/schemas/apiSchemas.ts`](../backend/src/schemas/apiSchemas.ts) — Zod 4 request validation schemas.
- [`backend/src/middleware/`](../backend/src/middleware/) — `requireAuth.ts` (verifies JWT via `jose`), `validate.ts`, `errorHandler.ts` (centralized Express 5 error & JSON 404 handlers).
- [`backend/src/services/authService.ts`](../backend/src/services/authService.ts) & [`aiClientService.ts`](../backend/src/services/aiClientService.ts) — Password hashing (`bcryptjs`), JWT signing (`jose`), and typed `ai-service` HTTP/SSE client with timeouts and `AbortSignal.any`.
- [`backend/src/controllers/`](../backend/src/controllers/) & [`routes/`](../backend/src/routes/) — Auth endpoints (`/api/auth/*`) and chat/coaching endpoints (`/api/chats/*`), including SSE relay, client-abort propagation, regenerate, structured question generation, and scoring.
- [`backend/src/utils/`](../backend/src/utils/) — Atomic helpers (`httpError.ts`, `getUtcDateKey.ts`, `deriveChatTitle.ts`, `loadAppMetadata.ts`, `parsePositiveInt.ts`).
- [`backend/src/phase1.test.ts`](../backend/src/phase1.test.ts) — Integration tests covering unauthenticated `401`, cross-user isolation (`404`), SSE streaming, structured questions, and daily limit (`429`).

### Frontend (`frontend/`)
- [`frontend/src/index.css`](../frontend/src/index.css) — Tailwind CSS v4 + `@plugin "@tailwindcss/typography";` (zero component `.css` files).
- [`frontend/src/api/`](../frontend/src/api/) — Typed `client.ts` (Bearer token + `ApiError`), `authApi.ts`, and `chatApi.ts` (SSE reader with `AbortSignal`).
- [`frontend/src/utils/`](../frontend/src/utils/) — Atomic helpers (`parseSseChunk.ts` + test, `formatTokenLabel.ts`, `copyToClipboard.ts`, `normalizeBaseUrl.ts` + test, `getErrorMessage.ts`).
- [`frontend/src/features/auth/AuthPage.tsx`](../frontend/src/features/auth/AuthPage.tsx) — Sign In / Create Account screen using React 19 `useActionState`, plus free-tier privacy reminder.
- [`frontend/src/features/chat/`](../frontend/src/features/chat/) — `ChatSidebar.tsx` (history, inline rename, delete, daily quota bar, mobile drawer), `MessageBubble.tsx` (Markdown + `remark-gfm` + `rehype-highlight` + Copy + Regenerate + token/temp pill + `QuestionSetCard` + `EvaluationCard`), `Composer.tsx` (Send/Stop, Temperature slider, Generate Questions & Score Answer forms), and `ChatWorkspace.tsx`.
- [`frontend/src/App.tsx`](../frontend/src/App.tsx) — Discriminated-union session gate (`checking` | `unauthenticated` | `authenticated`).

## How to Run and Test

### 1. Automated tests & builds
```powershell
cd E:\projects\ai-lesson\ai-service
.\.venv\Scripts\pytest -v

cd E:\projects\ai-lesson\backend
npm.cmd run typecheck; npm.cmd test; npm.cmd run build

cd E:\projects\ai-lesson\frontend
npm.cmd run typecheck; npm.cmd test; npm.cmd run build
```

### 2. Local env setup (copy examples, never commit `.env`)
- Copy `ai-service/.env.example` → `ai-service/.env` and set `GEMINI_API_KEY`, `GEMINI_MODEL`, and `INTERNAL_API_KEY`.
  *(Tip: set `LLM_PROVIDER=mock` to test the full chat UI without hitting Gemini quota!)*
- Copy `backend/.env.example` → `backend/.env` and set `MONGODB_URI`, a strong `JWT_SECRET` (≥ 32 chars), and the **same** `INTERNAL_API_KEY`.
- Copy `frontend/.env.example` → `frontend/.env` (`VITE_API_BASE_URL=http://localhost:8101`).

### 3. Run all 3 services locally
- Terminal 1 (`8102`): `cd E:\projects\ai-lesson\ai-service; .\.venv\Scripts\uvicorn app.main:app --reload --port 8102`
- Terminal 2 (`8101`): `cd E:\projects\ai-lesson\backend; npm.cmd run dev`
- Terminal 3 (`8100`): `cd E:\projects\ai-lesson\frontend; npm.cmd run dev`

Open `http://localhost:8100`.
- **Expected:** Create an account, send a message and watch words stream live, see the token count & temperature pill, click **Stop** mid-stream, click **Regenerate**, click **Copy**, ask a follow-up (keeps context), open **Generate questions** → click **Answer & score this question** → submit to see the structured Score Card.

### 4. Deliberate break-and-observe exercise
1. In `backend/.env`, temporarily change `INTERNAL_API_KEY` to a wrong value (e.g. `wrong-key`) and restart the backend.
2. Send a chat message from `http://localhost:8100`.
3. **Expected:** `ai-service` rejects the call with HTTP `401`, the backend catches it cleanly, **refunds** your daily quota increment, keeps `/health` up, and displays a clean error banner in the UI instead of crashing or leaking stack traces. Restore the matching key and retry to confirm recovery.

## Common Errors
- **Gemini `429 RESOURCE_EXHAUSTED` / `limit: 0`:** Your AI Studio project hit RPM/RPD limits or needs a different free-tier model ID in `GEMINI_MODEL`. Check **Usage & Limits** in Google AI Studio.
- **Gemini `HTTP 402: Your prepayment credits are depleted`:** Your API key belongs to a project with Cloud Billing/Prepay attached at `$0` balance. Unlink billing (or create a new project with **no billing attached**) in [Google AI Studio Projects](https://aistudio.google.com/projects) to stay on the Free Tier.
- **`401 Invalid internal API key`:** `INTERNAL_API_KEY` does not match between `backend/.env` and `ai-service/.env` (or Render dashboard).
- **`MONGODB_URI` connection failure:** Verify your Atlas M0 Network Access allowlist (`0.0.0.0/0` for Render free dynamic IPs) and URL-encode special characters in the password.
- **Lost login on hard refresh / new tab:** Expected with `sessionStorage` Bearer auth — opening a new tab starts a fresh session.
- **PowerShell `npm` policy / Vitest lowercase drive letter:** Use `npm.cmd` and uppercase `E:\` paths on Windows.

## Trade-offs
| Decision | Upside | Downside |
| :--- | :--- | :--- |
| **`Authorization: Bearer` in `sessionStorage` vs `SameSite=None` cookie** | Works reliably in every browser across separate `*.onrender.com` sites | Slightly more XSS exposure if untrusted HTML were ever rendered (mitigated by strict React/Markdown rendering; reviewed again in Phase 9) |
| **Mock-injected tests instead of live Mongo/Gemini in CI** | Fast (<5s), deterministic, zero secret/quota cost in GitHub Actions | Real Atlas/Gemini connectivity must still be smoke-tested manually with your live keys |
| **Sliding window (`MAX_CONTEXT_MESSAGES=12`)** | Predictable token usage & low latency on free tiers | Very old turns drop out of prompt memory (addressed with RAG/summary memory later) |
| **Atomic Mongo quota doc (`DailyUsage`)** | Survives server restarts & prevents concurrent race bypasses | Extra DB write per prompt (tiny, well within Atlas M0 512 MB) |

## Interview Questions
1. **What is a token, and why don't LLMs bill or enforce limits by word count?**
   LLMs split text into sub-word tokens (roughly ¾ of a word in English); unusual words or code split into more tokens. Limits and costs match the model's actual tokenized input/output size.
2. **How does temperature affect interview coaching vs structured scoring?**
   Lower temperature (`0.2`) concentrates probability on the most likely tokens for consistent, repeatable grading; higher temperature (`0.7`) allows more varied, natural coaching replies.
3. **Why is structured output (Pydantic JSON schema) better than asking for "JSON please" in the prompt?**
   Passing a formal schema constrains generation and validates fields at the boundary, eliminating malformed JSON, missing keys, and brittle regex parsing in the UI.
4. **Why use SSE instead of WebSockets for LLM chat streaming?**
   Streaming replies is one-way (server → client) over standard HTTP, works seamlessly through proxies and Render, supports simple `AbortController` cancellation, and needs no extra WebSocket state management.
5. **How does a stateless LLM "remember" earlier messages in a chat?**
   The backend loads the last `N` messages from MongoDB and sends the full window back to the LLM on every request.
6. **Why protect `ai-service` with `X-Internal-Key` instead of relying on obscurity?**
   Both `roundready-backend` and `roundready-ai` have public Render URLs. Without a shared key, anyone discovering the AI service URL could bypass auth/daily limits and exhaust your Gemini quota.
7. **How do you enforce per-user data isolation in MongoDB?**
   Always derive `userId` from the verified JWT (`req.user.id`), never from `req.body`, and include `userId` in every query/update/delete filter — returning `404` when another user's ID is requested.
8. **Why refund the daily quota count if the upstream LLM call fails before streaming?**
   A user shouldn't lose part of their free-tier daily allowance because of a transient rate limit, network error, or misconfigured model name.

## Official Doc Links
- [Google GenAI Python SDK (`google-genai`)](https://googleapis.github.io/python-genai/)
- [Gemini API Structured Outputs & Streaming](https://ai.google.dev/gemini-api/docs/structured-output)
- [Gemini API Rate Limits](https://ai.google.dev/gemini-api/docs/rate-limits)
- [MongoDB Atlas Free Tier](https://www.mongodb.com/docs/atlas/tutorial/deploy-free-tier-cluster/)
- [Zod v4 Documentation](https://zod.dev/)
- [React 19 `useActionState`](https://react.dev/reference/react/useActionState)
- [Tailwind CSS Typography Plugin](https://github.com/tailwindlabs/tailwindcss-typography)

*Last updated: 2026-12-25*

## Change history
- `2026-12-26` (Phase 6): Updated `scoreAnswer` in `backend/src/controllers/chatController.ts` to auto-record a `WeakTopic` in MongoDB whenever `score <= 6` so the LangGraph revision agent can remember weak areas (see [06-langgraph-agent.md](./06-langgraph-agent.md)).
- `2026-12-26` (Phase 3): Extended `POST /v1/chat/stream` and `chatController` with optional RAG context chunks, `citations`, and `grounded` metadata while preserving Phase 1 streaming/coaching behavior (see [03-rag.md](./03-rag.md)).
- `2026-12-25` (Phase 2): Replaced hardcoded `app/prompts.py` with the versioned `app/prompts/` registry package and added prompt metadata (`promptKey`, `promptVersion`, `promptSource`, `fallbackUsed`) to SSE `meta` and structured responses (see [02-prompts-tracing.md](./02-prompts-tracing.md)).
- `2026-12-25` (Phase 1 fix): Updated `ai-service/app/llm/gemini.py` to log Gemini API errors, surface `exc.message` cleanly, and catch Pydantic `ValidationError` on structured responses; documented the AI Studio `HTTP 402` billing-attached gotcha above.
- `2026-12-25` (Phase 1): Initial guide for LLM fundamentals, swappable Gemini provider, MongoDB Atlas persistence, Bearer JWT auth, per-user isolation, SSE streaming chat, and structured interview coaching.
