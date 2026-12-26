# Phase 4 — LangChain & Custom Tools

## What it is
Phase 4 adds **tool calling with strict Pydantic input validation** using **LangChain** (`langchain-google-genai` `4.x` + `langchain-core`). RoundReady exposes **4 custom interview-coach `@tool` functions** that Gemini can invoke inside a **bounded loop** (`MAX_TOOL_STEPS=3`), validates every argument before execution, feeds errors back cleanly as `ToolMessage`s for recovery, and renders expandable **Tool Execution Cards** inside the chat UI.

## Why it is used here
- **Deterministic logic over mental math:** LLMs can miscalculate averages, hours, or token budgets. Delegating calculations to validated Python tools makes outputs exact and auditable.
- **Safety via Pydantic validation + step cap:** Bad tool arguments never crash the server, and `MAX_TOOL_STEPS=3` stops runaway loops from draining your free-tier Gemini quota.
- **Clean foundation for Phases 5 & 6:** All 4 tools live cleanly under `ai-service/app/tools/` with JSON schemas so Phase 5 (**MCP**) wraps the exact same tools and Phase 6 (**LangGraph**) orchestrates them in a stateful graph.

## Architecture & Flow Diagram

```mermaid
flowchart LR
    U["Browser (Use tools panel<br/>+ ToolCallsCard)"] -->|"POST /api/chats/:id/tools"| B["backend/ (Express 5)<br/>Auth + Quota + Save"]
    B -->|"POST /v1/tools/chat<br/>(X-Internal-Key)"| A["ai-service/ (FastAPI)"]
    A --> L["ChatGoogleGenerativeAI<br/>bind_tools(4 tools)"]
    L -->|"AIMessage.tool_calls"| V{"Pydantic Validation<br/>& MAX_TOOL_STEPS=3"}
    V -->|"valid"| T["Custom @tool Functions<br/>schedule · readiness · tokens · checklist"]
    V -->|"invalid"| E["Error ToolMessage<br/>(safe recovery)"]
    T -->|"ToolMessage result"| L
    E --> L
    L -->|"final answer + toolCalls trace"| U
```

## How the Code Works

### AI Service (`ai-service/`)
- [`ai-service/app/tools/schemas.py`](../ai-service/app/tools/schemas.py) — Strict Pydantic `args_schema` models (`StudyScheduleInput`, `ReadinessScoreInput`, `TokenBudgetInput`, `InterviewChecklistInput`) with range constraints (`hours_per_week: 0.5..40`, `weeks: 1..12`, `scores: 1..10`) and LLM-facing descriptions.
- [`ai-service/app/tools/coaching_tools.py`](../ai-service/app/tools/coaching_tools.py) — Implements the 4 `@tool(args_schema=...)` functions:
  - `calculate_study_schedule` — balanced weekly revision allocations
  - `score_readiness` — exact average, min/max, gap to target, and verdict
  - `estimate_prompt_tokens` — token estimate and context budget `%`
  - `generate_interview_checklist` — role/topic/difficulty rubric checklist
  Plus `list_tool_specs()` and `execute_tool_safely()` (never throws unhandled errors on bad args).
- [`ai-service/app/tools/runner.py`](../ai-service/app/tools/runner.py) — `LangChainToolRunner` executing `ChatGoogleGenerativeAI(...).bind_tools(COACHING_TOOLS)` inside a bounded loop (`MAX_TOOL_STEPS=3`), appending `ToolMessage`s and attaching LangSmith trace metadata; plus deterministic `MockToolRunner` for offline tests and `LLM_PROVIDER=mock`.
- [`ai-service/app/prompts/local_prompts.json`](../ai-service/app/prompts/local_prompts.json) — Adds versioned **`roundready-tools-coach`** (`v1` & `v2`).
- [`ai-service/app/main.py`](../ai-service/app/main.py) — Exposes `X-Internal-Key`-protected `GET /v1/tools`, `POST /v1/tools/invoke`, and `POST /v1/tools/chat`.
- [`ai-service/tests/test_tools.py`](../ai-service/tests/test_tools.py) — Offline tests verifying valid outputs, Pydantic validation errors, unknown tool rejection, `401` auth, `400` direct invoke errors, and `/v1/tools/chat`.

### Backend (`backend/`)
- [`backend/src/routes/toolRoutes.ts`](../backend/src/routes/toolRoutes.ts) — Authenticated `GET /api/tools` and `POST /api/tools/invoke` (Zod-validated).
- [`backend/src/routes/chatRoutes.ts`](../backend/src/routes/chatRoutes.ts) & [`controllers/chatController.ts`](../backend/src/controllers/chatController.ts) — `POST /api/chats/:chatId/tools` enforces auth, ownership, daily quota (refunded on error), and saves `toolCalls` + `stepsUsed` on the assistant message (`kind: "tools"`).
- [`backend/src/phase4.test.ts`](../backend/src/phase4.test.ts) — Integration test covering `401`, `/api/tools`, cross-user `404` isolation, and saving tool-call traces.

### Frontend (`frontend/`)
- [`frontend/src/features/chat/ToolCallsCard.tsx`](../frontend/src/features/chat/ToolCallsCard.tsx) — Expandable tool chips (`ok` emerald vs validation error red) revealing validated JSON args and tool output above the coach's Markdown reply.
- [`frontend/src/features/chat/Composer.tsx`](../frontend/src/features/chat/Composer.tsx) — **Use tools** button opening a focused form with 3 one-click sample prompts (*Study schedule*, *Readiness score*, *Prep checklist*).
- [`frontend/src/features/chat/ToolCallsCard.test.tsx`](../frontend/src/features/chat/ToolCallsCard.test.tsx) — Tests expanding args/output and displaying validation errors.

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

### 2. Test live in chat
1. Restart `ai-service` and `backend` so `langchain-google-genai` and `/api/tools` routes load.
2. Open `http://localhost:8100` → click **Use tools**.
3. Click **Study schedule** sample → **Run with tools**.
   - **Expected:** Green `calculate_study_schedule` chip appears; clicking it reveals the validated JSON args & exact `12`-hour weekly plan; coach summarizes it in Markdown below.
4. Try **Readiness score** (*"My mock interview scores are 6, 7, 5, 8 and my target score is 8."*) → exact average `6.5`, gap `1.5`.

### 3. Deliberate break-and-observe exercise
Invoke `POST http://localhost:8102/v1/tools/invoke` (with your `X-Internal-Key`) with invalid arguments:
```powershell
Invoke-RestMethod -Method Post -Uri http://localhost:8102/v1/tools/invoke `
  -Headers @{"X-Internal-Key"="<your-internal-key>"} `
  -ContentType "application/json" `
  -Body '{"name":"calculate_study_schedule","args":{"weak_topics":["React"],"hours_per_week":-5}}'
```
*(Or call `POST http://localhost:8101/api/tools/invoke` with your Bearer token.)*
- **Expected:** HTTP **`400`** with `Validation failed — hours_per_week: Input should be greater than or equal to 0.5`. The tool never executes and the server stays healthy.

## Common Errors
- **`langchain_google_genai` import error after pulling:** Restart using the updated `.venv` after running `pip install -r requirements.txt`.
- **Tool step limit reached:** The model kept calling tools beyond `MAX_TOOL_STEPS=3`; narrow the question or raise `MAX_TOOL_STEPS` carefully (higher steps burn more free-tier RPM/RPD quota).
- **Gemini `429` during tool calling:** Each tool-calling turn makes at least **2** LLM calls (1 to choose tools + 1 to summarize results), so it uses RPM faster than regular chat.

## Trade-offs
| Decision | Upside | Downside |
| :--- | :--- | :--- |
| **Separate `/v1/tools/chat` endpoint vs mixing into `/v1/chat/stream`** | Clean isolation of tool loops & traces; zero risk to existing RAG/chat streaming | Tool-calling replies return as a single JSON turn instead of token-by-token streaming (upgraded in LangGraph Phase 6) |
| **Strict Pydantic validation with `execute_tool_safely`** | Invalid LLM arguments become recoverable `ToolMessage` errors instead of 500 crashes | Slightly more schema boilerplate |
| **`MAX_TOOL_STEPS=3`** | Protects Gemini free-tier quota from infinite loops | Complex multi-step plans stop early (addressed with stateful graph planning in Phase 6) |

## Interview Questions
1. **How does tool calling work under the hood — does the LLM actually execute Python code?**
   No. The LLM only emits a structured JSON request (`name` + `args`). Your application validates the args, runs the Python function safely, and sends the output back as a `ToolMessage`.
2. **Why attach a Pydantic `args_schema` with `Field(description=...)` to every `@tool`?**
   The JSON schema guides the model on exact types/purposes *and* validates untrusted model output before your code executes.
3. **Why return validation errors as a `ToolMessage` instead of raising an exception?**
   Returning the error lets the model see what went wrong (e.g., `hours_per_week must be >= 0.5`) and self-correct on the next turn without crashing the user's request.
4. **Why is a `MAX_TOOL_STEPS` loop guard mandatory in production?**
   A confused or prompt-injected model can call tools in an infinite loop, burning API quotas, latency, and money.
5. **What is the cost/latency trade-off of tool calling?**
   Each tool turn typically triggers at least two LLM calls (tool decision + final synthesis), doubling RPM consumption and adding round-trip latency.
6. **Why separate the tool execution contract (`COACHING_TOOLS`) from the web route?**
   The exact same tools can be reused across LangChain (Phase 4), an MCP server (Phase 5), and a LangGraph agent (Phase 6) without duplicating logic.
7. **Why use `tool_choice="auto"` by default instead of forcing a tool?**
   Forcing tools wastes calls on simple questions that don't need them; `"auto"` lets the model invoke a tool only when it helps.
8. **How do you test tool-calling endpoints in CI without calling Gemini?**
   Inject a deterministic `MockToolRunner` behind a `Protocol` interface so tests verify schemas, auth, validation errors, and persistence offline in milliseconds.

## Official Doc Links
- [LangChain Google GenAI Integration (`ChatGoogleGenerativeAI`)](https://python.langchain.com/docs/integrations/chat/google_generative_ai/)
- [LangChain Tools & `@tool` Decorator](https://python.langchain.com/docs/concepts/tools/)
- [LangChain Tool Calling](https://python.langchain.com/docs/concepts/tool_calling/)
- [Pydantic v2 Field Validation](https://docs.pydantic.dev/latest/concepts/fields/)

*Last updated: 2026-12-26*

## Change history
- `2026-12-26` (Phase 5): Wrapped `execute_tool_safely()` and all 4 Phase 4 tools inside the official `mcp` 2.x `MCPServer` (`ai-service/app/mcp_server.py`) with zero duplicated business logic (see [05-mcp.md](./05-mcp.md)).
- `2026-12-26` (Phase 4): Initial guide for LangChain custom `@tool` functions, Pydantic input validation, bounded loop execution (`MAX_TOOL_STEPS=3`), `/v1/tools/*` + `/api/tools/*`, and `ToolCallsCard` UI.
