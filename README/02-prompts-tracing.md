# Phase 2 — Prompt Registry & LangSmith Tracing

## What it is
Phase 2 upgrades RoundReady from hardcoded Python prompt strings to a **versioned Prompt Registry** (`remote` LangSmith Prompt Hub **or** `local` JSON catalog) with **TTL caching**, **instant rollback**, and **automatic local fallback** — and adds **LangSmith tracing** (`@traceable` + metadata) so every LLM call is observable.

## Why it is used here
- **Versioned prompts & rollback:** Prompts evolve like code. Keeping `v1` and `v2` versions under named keys (`roundready-coach`, `roundready-generate-questions`, `roundready-score-answer`) lets you test improvements and roll back immediately via `PROMPT_VERSION_REF` or a remote tag without rewriting code.
- **Provider-agnostic source flag:** `PROMPT_REGISTRY_SOURCE` uses `local` or `remote` (not a vendor name), matching our swappable `LLMProvider` design.
- **Resilient local fallback:** If LangSmith is unreachable, unconfigured, or a tag is missing, `PromptRegistry` logs a warning and falls back to `local_prompts.json` (`fallback_used: true`) instead of breaking chat.
- **Observability via tracing:** LangSmith records traces, prompt version/source metadata, model, temperature, token counts, latency, and errors — free on the Developer plan (5,000 traces/month, 14-day retention, no card required).

## Architecture & Flow Diagram

```mermaid
flowchart LR
    U["Browser (Prompts Popover<br/>+ reply metadata pill)"] --> B["backend/ (Express 5)<br/>/api/prompts, /api/chats/*"]
    B -->|"X-Internal-Key"| A["ai-service/ (FastAPI)<br/>/v1/prompts, /v1/chat/stream,<br/>/v1/interview/*"]
    A --> R["PromptRegistry<br/>(TTL cache + fallback)"]
    R -->|"SOURCE=remote"| RH["LangSmith Prompt Hub<br/>(pull_prompt name:ref)"]
    R -.->|"SOURCE=local or fallback"| LP["app/prompts/local_prompts.json<br/>(v1, v2)"]
    A --> T["app/tracing.py<br/>(@traceable, no-op if off)"]
    T -.-> LS["LangSmith Traces"]
    A --> G["LLMProvider (Gemini / Mock)"]
```

## How the Code Works

### AI Service (`ai-service/`)
- [`ai-service/app/prompts/local_prompts.json`](../ai-service/app/prompts/local_prompts.json) — Versioned local catalog holding `v1` and `v2` system prompts for `roundready-coach`, `roundready-generate-questions`, and `roundready-score-answer`.
- [`ai-service/app/prompts/registry.py`](../ai-service/app/prompts/registry.py) — Implements `ResolvedPrompt` and `PromptRegistry`:
  - `PROMPT_REGISTRY_SOURCE=local` reads directly from `local_prompts.json`.
  - `PROMPT_REGISTRY_SOURCE=remote` pulls `f"{key}:{ref}"` from LangSmith Prompt Hub via `client.pull_prompt()`, extracts the system message template, and falls back to local on any failure.
  - Caches results in memory for `PROMPT_CACHE_TTL_SECONDS` (`300s` default); `clear_cache()` enables instant rollback/tag refreshes.
- [`ai-service/app/tracing.py`](../ai-service/app/tracing.py) — Enables LangSmith env vars only when `LANGSMITH_TRACING=true` and `LANGSMITH_API_KEY` is set. Provides `trace_run` (`@traceable`) and `attach_trace_metadata` (never breaks responses if tracing fails).
- [`ai-service/scripts/push_prompts.py`](../ai-service/scripts/push_prompts.py) — One-shot CLI helper pushing local prompt versions as `ChatPromptTemplate` objects to LangSmith Prompt Hub (`--version v1 --tag prod`).
- [`ai-service/app/main.py`](../ai-service/app/main.py) — Resolves prompts per request, attaches prompt/model/token metadata to traces and SSE/JSON responses, and exposes `GET /v1/prompts` and `POST /v1/prompts/refresh` behind `X-Internal-Key`.
- [`ai-service/tests/test_prompt_registry.py`](../ai-service/tests/test_prompt_registry.py) — Tests local `v1`/`v2` resolution & rollback, remote caching & invalidation, automatic fallback on remote errors, and `/v1/prompts` + stream metadata.

### Backend (`backend/`)
- [`backend/src/types/domain.ts`](../backend/src/types/domain.ts) — Extended `MessageMeta` with `promptKey`, `promptVersion`, `promptSource`, and `fallbackUsed`; added `PromptRegistryStatus`.
- [`backend/src/services/aiClientService.ts`](../backend/src/services/aiClientService.ts) — Added `listPrompts()` and `refreshPrompts()` using a shared `requestJson()` helper.
- [`backend/src/controllers/chatController.ts`](../backend/src/controllers/chatController.ts) — Preserves prompt metadata on saved assistant messages (both streaming and structured coaching).
- [`backend/src/routes/promptRoutes.ts`](../backend/src/routes/promptRoutes.ts) — Authenticated proxy routes `GET /api/prompts` and `POST /api/prompts/refresh` mounted in [`app.ts`](../backend/src/app.ts).

### Frontend (`frontend/`)
- [`frontend/src/utils/formatTokenLabel.ts`](../frontend/src/utils/formatTokenLabel.ts) — Formats reply metadata pills as e.g. `30 tok · temp 0.7 · coach@v1 (local)` or `(local fallback)`.
- [`frontend/src/api/promptApi.ts`](../frontend/src/api/promptApi.ts) — Typed client for `/api/prompts` and `/api/prompts/refresh`.
- [`frontend/src/features/chat/PromptsPopover.tsx`](../frontend/src/features/chat/PromptsPopover.tsx) — Header popover showing registry mode (`local`/`remote`), tracing status, active version per prompt, fallback warnings, and a **Refresh** button.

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

### 2. Local version switch & rollback (offline — no LangSmith account needed)
1. Ensure `ai-service/.env` has `PROMPT_REGISTRY_SOURCE=local` and `PROMPT_VERSION_REF=v1`.
2. Start all 3 services and click **Prompts** in the top header of `http://localhost:8100`.
   - **Expected:** All 3 prompts show `v1 · local`. Every reply pill shows `coach@v1 (local)`.
3. Change `PROMPT_VERSION_REF=v2` in `ai-service/.env` (uvicorn auto-reloads) and click **Refresh** inside the **Prompts** popover.
   - **Expected:** Prompts switch to `v2 · local`, and chat replies shift to the structured bar-raiser style (Direct answer → Why it matters → Follow-up).
4. Roll back by changing `PROMPT_VERSION_REF=v1`.

### 3. Connect free LangSmith account (optional, whenever ready)
1. Sign up free (no credit card) at https://smith.langchain.com and create an API key.
2. Add to `ai-service/.env`:
   ```env
   LANGSMITH_TRACING=true
   LANGSMITH_API_KEY=lsv2_pt_...
   LANGSMITH_PROJECT=roundready
   ```
3. Push `v1` and `v2` to Prompt Hub:
   ```powershell
   cd E:\projects\ai-lesson\ai-service
   .\.venv\Scripts\python -m scripts.push_prompts --version v1 --tag prod
   .\.venv\Scripts\python -m scripts.push_prompts --version v2
   ```
4. Set `PROMPT_REGISTRY_SOURCE=remote` and `PROMPT_VERSION_REF=prod`, restart `ai-service`, send a message, and inspect both **Prompts** in RoundReady and **Tracing** in LangSmith.

### 4. Deliberate break-and-observe exercise
1. Set `PROMPT_REGISTRY_SOURCE=remote` in `ai-service/.env` with a missing or wrong `LANGSMITH_API_KEY`.
2. Open **Prompts** in `http://localhost:8100` and click **Refresh** (then send a chat message).
3. **Expected:** Instead of crashing, RoundReady falls back automatically to `local_prompts.json`, shows amber `v1 · fallback` with the reason in the **Prompts** popover, and marks the reply pill `(local fallback)`. Restore `PROMPT_REGISTRY_SOURCE=local` (or a valid key) to clear the warning.

## Common Errors
- **`Unknown PROMPT_REGISTRY_SOURCE` warning:** Only `local` and `remote` are valid values; anything else defaults safely to `local`.
- **Prompt edit in LangSmith doesn't show up immediately:** `PromptRegistry` caches pulled prompts for `PROMPT_CACHE_TTL_SECONDS` (`300s`). Click **Refresh** inside the **Prompts** popover (or call `POST /api/prompts/refresh`) to clear the cache immediately.
- **No traces showing in LangSmith:** Confirm both `LANGSMITH_TRACING=true` **and** a valid `LANGSMITH_API_KEY` are set on `ai-service/.env` (and restart `uvicorn`).
- **`No prompt owner specified` when running `push_prompts`:** Either (a) set `LANGSMITH_PROMPT_OWNER=<your-handle>` in `ai-service/.env` (from LangSmith Prompt Hub / Settings), or (b) verify `LANGSMITH_ENDPOINT` matches your account region (US: `https://api.smith.langchain.com`, EU: `https://eu.api.smith.langchain.com`).
- **5,000 trace cap hit on Developer plan:** Free personal orgs stop ingesting traces at 5,000/month with no billing; your app keeps running normally.

## Trade-offs
| Decision | Upside | Downside |
| :--- | :--- | :--- |
| **`PROMPT_REGISTRY_SOURCE=local \| remote`** | Vendor-neutral config; easy to swap prompt hubs later | Minor extra indirection in `PromptRegistry` |
| **In-memory TTL cache (300s)** | Low latency & protects LangSmith API limits | Tag updates wait up to 5 min unless **Refresh** is clicked |
| **Silent local fallback on remote failure** | High availability — chat never goes down during hub outages | Could mask a bad key/tag unless you check the amber fallback badge / logs |
| **Returning `meta` on top of structured JSON** | Keeps Gemini's Pydantic schema clean without polluting it with metadata | Route skips FastAPI `response_model` validation on the outer envelope |

## Interview Questions
1. **Why should prompts live in a registry instead of hardcoded strings?**
   You get immutable version history, instant rollbacks, A/B comparison across evaluations, and decoupling from app deployments.
2. **Why pin a prompt to a commit hash or tag (`:prod`) instead of pulling `latest`?**
   Pulling mutable `latest` means an unreviewed UI edit can silently regress production immediately. Tags/hashes keep deployments reproducible.
3. **Why keep a local fallback when using a remote prompt hub?**
   External SaaS APIs can time out or go down; a versioned local fallback prevents prompt fetching from becoming a single point of failure.
4. **What problem does TTL caching solve for a prompt registry, and what trade-off does it introduce?**
   Caching avoids an extra network round-trip on every LLM call and reduces rate-limit usage; the trade-off is a short delay before tag updates propagate unless you manually invalidate the cache.
5. **What is the difference between application logs and LLM tracing?**
   Logs record discrete text lines (e.g. HTTP status); traces record structured parent/child spans showing exact prompt version, inputs, model params, token counts, latency, and outputs for every step of an AI call.
6. **Why log `promptVersion` and `promptSource` inside every saved chat message and trace?**
   When a user reports a bad answer later, you can reproduce the exact prompt + temperature + model that produced it and verify whether a fallback fired.
7. **Why use a vendor-neutral env var like `PROMPT_REGISTRY_SOURCE=remote|local`?**
   It decouples app configuration from one vendor, making it easier to swap LangSmith for MLflow (Phase 8) or another registry without renaming deployment config.
8. **How do you make sure tracing failures never crash production chat requests?**
   Guard trace metadata writes inside `try/except`, make tracing a no-op when disabled/unconfigured, and never block user-facing responses on observability calls.

## Official Doc Links
- [LangSmith Developer Plan & Limits](https://docs.langchain.com/langsmith/billing)
- [LangSmith Observability & `@traceable`](https://docs.langchain.com/langsmith/observability-quickstart)
- [LangSmith Prompt Management (`pull_prompt` / `push_prompt`)](https://docs.langchain.com/langsmith/manage-prompts)
- [LangSmith Tracing Env Vars](https://docs.langchain.com/langsmith/trace-with-langchain)

*Last updated: 2026-12-25*

## Change history
- `2026-12-26` (Phase 4): Added `roundready-tools-coach` (`v1` & `v2`) to `local_prompts.json` (total 5 managed prompts) for validated tool calling (see [04-langchain-tools.md](./04-langchain-tools.md)).
- `2026-12-26` (Phase 3): Added `roundready-rag-coach` (`v1` & `v2`) to `local_prompts.json` (total 4 managed prompts) with inline citation and "I don't know" grounding rules (see [03-rag.md](./03-rag.md)).
- `2026-12-25` (Phase 2 fix): Added optional `LANGSMITH_PROMPT_OWNER` for qualified `owner/prompt` identifiers, fixed `push_prompts.py` to pass `commit_tags` (required for `:v1` / `:prod` pinning) and `is_public=False`, and documented the `No prompt owner specified` error.
- `2026-12-25` (Phase 2): Initial guide for versioned prompt registry (`local` | `remote`), TTL caching, rollback, local fallback, LangSmith tracing, and `PromptsPopover` UI.
