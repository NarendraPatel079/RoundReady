# 06 — Stateful LangGraph Agent & Human Approval

## What It Is
**LangGraph** models an AI workflow as a **state machine (directed graph)** instead of a rigid one-way chain:
- **State (`TypedDict`):** A single shared dictionary passed through every step (`weak_topics`, `draft_plan`, `attempts`, `step_count`, `node_trace`, `approval_decision`).
- **Nodes:** Small Python functions that read state, perform one focused task, and return partial state updates.
- **Conditional edges:** Branching rules that choose the next node dynamically (for example, retrying `draft_plan` on failure up to `AGENT_MAX_RETRIES`, or stopping safely when `AGENT_MAX_STEPS` is reached).
- **Checkpointer (`MemorySaver`):** Snapshots graph state at every node keyed by `thread_id`, allowing a run to **pause mid-flight** and resume later.
- **Human-in-the-loop (`interrupt()` + `Command(resume=...)`):** Pauses execution inside the `human_approval` node and waits for a real human decision before finalizing.

## Why It Is Used Here
RoundReady's product brief requires two stateful agent guarantees:
1. **Remember weak topics** across sessions (persisted per user in MongoDB whenever `score_answer` scores **≤ 6/10**).
2. **Ask for explicit approval before saving or changing a study plan.**

LangGraph makes that guarantee structural instead of prompt-based: even if the model drafts a plan immediately, the graph **cannot** proceed past `human_approval` until the user explicitly clicks **Approve & Save Plan** or **Reject**.

## Architecture / Flow Diagram

```mermaid
flowchart TD
    UI["React UI<br/>(Composer: Plan revision / StudyPlanApprovalCard)"]
    API["Express API<br/>(POST /api/chats/:chatId/agent/plan & /resume<br/>GET /api/agent/memory)"]
    AI["FastAPI AI Service<br/>(POST /v1/agent/plan/start & /resume)"]
    DB[("MongoDB Atlas M0<br/>WeakTopic, StudyPlan, Message")]

    subgraph LG["LangGraph StateGraph (MemorySaver by thread_id)"]
        S([START]) --> V["validate_and_analyze<br/>(dedupe & merge weak topics)"]
        V -->|"valid"| D["draft_plan<br/>(calculate_study_schedule)"]
        V -->|"empty topics"| F1([END: failed])
        D --> C{"Valid plan?"}
        C -->|"error & attempts <= max_retries<br/>& step_count < max_steps"| D
        C -->|"limit exceeded"| F2([END: failed])
        C -->|"valid"| H["human_approval<br/>interrupt() -> PAUSE<br/>(zero DB writes!)"]
        H -->|"Command(resume=approve|reject)"| FIN["finalize_plan"]
        FIN --> E([END])
    end

    UI -->|"Draft plan"| API
    API -->|"read remembered WeakTopics"| DB
    API -->|"X-Internal-Key"| AI
    AI --> S
    H -.->|"awaiting_approval (StudyPlan NOT saved)"| UI
    UI -->|"Approve & Save / Reject"| API
    API -->|"resume thread_id"| AI
    API -->|"ONLY if approved: upsert StudyPlan"| DB
```

## How the Code Works

### AI Service (`ai-service/`, port `8102`)
- [ai-service/app/agent/state.py](../ai-service/app/agent/state.py): Defines `RevisionAgentState` (`TypedDict`).
- [ai-service/app/agent/graph.py](../ai-service/app/agent/graph.py):
  - `build_revision_graph(checkpointer, tool_executor)` builds the compiled `StateGraph`.
  - `validate_and_analyze` deduplicates and caps topics at 10; fails cleanly if empty.
  - `draft_plan` increments `attempts` & `step_count` and calls `execute_tool_safely("calculate_study_schedule", ...)` (injectable `tool_executor` keeps retry tests deterministic and offline).
  - `human_approval` calls `interrupt(...)` — **strictly idempotent with zero DB writes**, because LangGraph re-runs an interrupted node from the top when resuming.
  - `finalize_plan` sets `final_status` (`approved` or `rejected`) and builds the summary.
  - `start_revision_agent(...)` and `resume_revision_agent(...)` wrap execution with LangSmith `@trace_run` metadata and raise `LookupError` for unknown or already-completed `threadId`s.
- [ai-service/app/config.py](../ai-service/app/config.py): Adds `agent_max_steps` (default `8`) and `agent_max_retries` (default `2`).
- [ai-service/app/schemas.py](../ai-service/app/schemas.py): Adds `StartAgentPlanRequest` and `ResumeAgentPlanRequest`.
- [ai-service/app/main.py](../ai-service/app/main.py): Exposes `X-Internal-Key`-protected `POST /v1/agent/plan/start` and `POST /v1/agent/plan/resume` (maps `LookupError` to HTTP `404`).
- [ai-service/tests/test_agent.py](../ai-service/tests/test_agent.py): Offline `pytest` coverage for pause/approve, reject, retry recovery, step/retry exhaustion, `401` auth guard, and `404` unknown thread.

### Backend (`backend/`, port `8101`)
- [backend/src/models/studyPlanModel.ts](../backend/src/models/studyPlanModel.ts): One saved `StudyPlan` document per `userId` (`unique: true`).
- [backend/src/models/weakTopicModel.ts](../backend/src/models/weakTopicModel.ts): Per-user `WeakTopic` memory (`{ userId, topic }` unique index, tracks `lastScore` & `occurrences`).
- [backend/src/models/messageModel.ts](../backend/src/models/messageModel.ts): Adds `"plan_proposal"` message kind.
- [backend/src/repositories/mongoRepositories.ts](../backend/src/repositories/mongoRepositories.ts): Adds `StudyPlanRepository`, `WeakTopicRepository`, and `MessageRepository.updateMessageData`.
- [backend/src/services/aiClientService.ts](../backend/src/services/aiClientService.ts): Adds `startAgentPlan()` and `resumeAgentPlan()`, forwarding HTTP `404` cleanly.
- [backend/src/controllers/chatController.ts](../backend/src/controllers/chatController.ts):
  - `scoreAnswer` automatically records a `WeakTopic` whenever `evaluation.score <= 6`.
  - `startAgentPlan` merges requested topics with remembered weak topics, calls `/v1/agent/plan/start`, saves a `"plan_proposal"` chat message, and **does NOT touch `StudyPlan`**.
  - `resumeAgentPlan` resumes the paused `threadId`, upserts `StudyPlan` **ONLY when `status === "approved"`**, and updates the saved message card status.
- [backend/src/routes/agentRoutes.ts](../backend/src/routes/agentRoutes.ts): `GET /api/agent/memory` returns the authenticated user's saved `StudyPlan` and `WeakTopic[]`.
- [backend/src/routes/chatRoutes.ts](../backend/src/routes/chatRoutes.ts): Mounts `POST /:chatId/agent/plan` and `POST /:chatId/agent/resume` with Zod validation.
- [backend/src/phase6.test.ts](../backend/src/phase6.test.ts): Tests weak-topic memory on score `5/10`, pause without saving, cross-user `404` isolation, reject leaves `StudyPlan` null, and approve persists `StudyPlan`.

### Frontend (`frontend/`, port `8100`)
- [frontend/src/api/agentApi.ts](../frontend/src/api/agentApi.ts): Typed `fetchAgentMemory`, `startAgentPlan`, `resumeAgentPlan`.
- [frontend/src/features/chat/StudyPlanApprovalCard.tsx](../frontend/src/features/chat/StudyPlanApprovalCard.tsx) + [StudyPlanApprovalCard.test.tsx](../frontend/src/features/chat/StudyPlanApprovalCard.test.tsx): Displays status badge, node execution trace, retry/step counts, weekly hours table, optional feedback input, and **Approve & Save Plan** / **Reject** buttons (hidden once decided).
- [frontend/src/features/chat/Composer.tsx](../frontend/src/features/chat/Composer.tsx): Adds **Plan revision** pill and form pre-filled with remembered weak topics (`6` hrs/week, `2` weeks).
- [frontend/src/features/chat/ChatSidebar.tsx](../frontend/src/features/chat/ChatSidebar.tsx): Adds compact **Study Plan & Memory** box showing saved plan and remembered weak topic pills.
- [frontend/src/features/chat/MessageBubble.tsx](../frontend/src/features/chat/MessageBubble.tsx) & [ChatWorkspace.tsx](../frontend/src/features/chat/ChatWorkspace.tsx): Wires approval decisions and refreshes sidebar memory after scoring or approving.

## How to Run and Test

### Automated tests
Run from the repository root (PowerShell — use uppercase `E:\` and `npm.cmd` on Windows):

```powershell
# 1. AI service (LangGraph pause, resume, retry, step limit, 401/404)
Set-Location E:\projects\ai-lesson\ai-service; .\.venv\Scripts\pytest -v

# 2. Backend (typecheck + tests + build)
Set-Location E:\projects\ai-lesson\backend; npm.cmd run typecheck; npm.cmd test; npm.cmd run build

# 3. Frontend (typecheck + tests + build)
Set-Location E:\projects\ai-lesson\frontend; npm.cmd run typecheck; npm.cmd test; npm.cmd run build
```

### Live app flow (`http://localhost:8100`)
1. Score an answer with low depth (≤ 6/10) — confirm the topic appears as a pill under **Study Plan & Memory** in the sidebar.
2. Click **Plan revision** → verify remembered weak topics pre-fill → keep `6` hrs/week, `2` weeks → click **Draft plan**.
3. Verify the inline card shows **Awaiting your approval**, the node trace ending in `human_approval (paused)`, and the sidebar still says **No saved study plan yet.**
4. Click **Reject** → confirm badge updates to **Rejected**, buttons disappear, and the sidebar still shows no saved plan.
5. Click **Plan revision** → **Draft plan** again → click **Approve & Save Plan** → confirm badge updates to **Approved & Saved** and the sidebar updates with your saved plan!

### Deliberate Break-and-Observe Exercise
Send a resume request with a fake/expired `threadId` directly to `ai-service` (with your local `INTERNAL_API_KEY`):

```powershell
Invoke-RestMethod -Method Post `
  -Uri "http://localhost:8102/v1/agent/plan/resume" `
  -Headers @{ "X-Internal-Key" = "<your-local-internal-key>"; "Content-Type" = "application/json" } `
  -Body '{"thread_id":"does-not-exist","decision":"approve"}'
```

**Expected result:** HTTP `404` (`No paused agent thread found for threadId 'does-not-exist'.`). Notice that your saved `StudyPlan` in MongoDB is completely untouched.

## Common Errors
- **`404 No paused agent thread found`** — On Render free tier, `MemorySaver` lives in RAM, so sleeping/restarting clears paused drafts. Re-draft the plan to create a fresh `thread_id`.
- **`404 Agent thread is already completed`** — The user already approved or rejected that thread; the card hides buttons after decision to prevent double-submit.
- **`401 Invalid or missing internal API key`** — Direct calls to `/v1/agent/*` require the `X-Internal-Key` header matching `ai-service/.env`.
- **Plan draft fails with `Stopped after N attempt(s)`** — `draft_plan` hit `AGENT_MAX_RETRIES` or `AGENT_MAX_STEPS`. Inspect the `nodeTrace` pills on the failed card.

## Trade-offs
| Decision | Upside | Trade-off |
| :--- | :--- | :--- |
| **`MemorySaver` checkpointer** | Zero extra DB collections, zero cost, instant pause/resume locally | Paused (unapproved) threads vanish on restart/sleep; production multi-instance deployments use a persistent checkpointer (e.g. Postgres/MongoDB saver) |
| **DB write strictly in Express after resume** | Guarantees `human_approval` is idempotent and `StudyPlan` can never be mutated during a pause or retry | Requires the backend to persist the final approved plan atomically after `/v1/agent/plan/resume` returns |
| **Deterministic `calculate_study_schedule` inside `draft_plan`** | Predictable hours math, zero hallucinated arithmetic, works offline in tests | Less free-form than letting an LLM invent arbitrary schedules |
| **Fixed `AGENT_MAX_STEPS=8` & `AGENT_MAX_RETRIES=2`** | Prevents infinite retry loops and runaway free-tier latency | A transient outage longer than 2 retries stops cleanly and asks the user to retry |

## Interview Questions
1. **How is LangGraph different from a linear LangChain chain?**
   A chain runs a fixed A → B → C sequence. LangGraph is a stateful cyclic graph supporting loops, retries, conditional branching, checkpointed memory, and pausing for human approval.
2. **What is the role of `thread_id` in LangGraph?**
   It keys the checkpointer so LangGraph knows which conversation or paused execution snapshot to load, inspect (`get_state`), and resume.
3. **Why must a node calling `interrupt()` be idempotent with no side effects before `interrupt()`?**
   When resumed with `Command(resume=...)`, LangGraph re-executes that node from the top until it receives the resumed value. Any DB write placed before `interrupt()` would execute twice!
4. **Why store `StudyPlan` and `WeakTopic` in MongoDB instead of relying only on `MemorySaver`?**
   `MemorySaver` lives in process RAM and resets whenever a container restarts or sleeps (such as Render free tier). Approved plans and remembered weak topics need durable per-user persistence.
5. **What happens if a tool fails inside `draft_plan`?**
   `draft_plan` increments `attempts` and `step_count` and returns the error. The conditional edge retries only while `attempts <= max_retries` and `step_count < max_steps`; otherwise it ends cleanly with `status: "failed"`.
6. **How do you enforce per-user isolation on human-in-the-loop resume endpoints?**
   The backend verifies `chatRepo.findByIdForUser(chatId, req.user.id)` before calling `ai-service` and scopes both `StudyPlan` upserts and `Message` updates by `req.user.id`.
7. **Why cap both `max_retries` AND `max_steps`?**
   `max_retries` bounds a single failing node, while `max_steps` is a global circuit breaker preventing loops across multiple nodes from spinning indefinitely.
8. **How would you scale LangGraph checkpointing beyond one container?**
   Swap `MemorySaver` for a persistent shared checkpointer (such as `PostgresSaver` or MongoDB saver) so any replica can resume a paused `thread_id`.

## Official Doc Links
- [LangGraph Overview](https://langchain-ai.github.io/langgraph/)
- [LangGraph Interrupts & Human-in-the-Loop](https://langchain-ai.github.io/langgraph/how-tos/human_in_the_loop/wait-user-input/)
- [LangGraph Persistence & Checkpointers](https://langchain-ai.github.io/langgraph/concepts/persistence/)
- [LangGraph Graph API (`StateGraph`, `Command`)](https://langchain-ai.github.io/langgraph/concepts/low_level/)

*Last updated: 2026-12-26*

## Change history
- `2026-12-26` (Phase 6): Created guide covering the LangGraph `StateGraph` revision planner, `MemorySaver` checkpoints, `interrupt()` / `Command(resume=...)` human approval, retry & step-limit guardrails, MongoDB weak-topic memory, and `StudyPlanApprovalCard` UI.
