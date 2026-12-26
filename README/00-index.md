# RoundReady — Learning Guides Index

**RoundReady** is an AI Interview Coach built in phases as a production-style full-stack and agentic AI project. Each phase ships working code, automated tests, deployment config, and a topic guide in this folder.

## Stack Overview
- **Frontend (`frontend/`):** React + TypeScript + Vite + Tailwind CSS v4 (Render Static Site, local port `8100`)
- **Backend (`backend/`):** Node.js + Express 5 + TypeScript (Render Free Web Service, local port `8101`)
- **AI Service (`ai-service/`):** Python 3.12 + FastAPI (Render Free Web Service, local port `8102`)
- **Centralized App Config:** `app.config.json` (name & version shared by all three services)
- **Database & Vector Search (Phase 3+):** MongoDB Atlas M0 free tier
- **Databricks Track (Phase 8):** Separate learning notebooks in `databricks/` (no live runtime dependency)

## Topic Guides

| Phase | Guide | Status |
| :--- | :--- | :--- |
| 0 | [00-setup.md](./00-setup.md) — Monorepo, health checks, CI, Render Blueprint | Complete |
| 1 | [01-llm-basics.md](./01-llm-basics.md) — LLMs, prompt engineering, auth, streaming chat | Complete |
| 2 | [02-prompts-tracing.md](./02-prompts-tracing.md) — Prompt registry & LangSmith tracing | Complete |
| 3 | [03-rag.md](./03-rag.md) — File ingestion, chunking, embeddings, vector search, citations | Complete |
| 4 | [04-langchain-tools.md](./04-langchain-tools.md) — LangChain & custom tools with validation | Complete |
| 5 | [05-mcp.md](./05-mcp.md) — MCP server & client | Complete |
| 6 | [06-langgraph-agent.md](./06-langgraph-agent.md) — Stateful LangGraph agent & human approval | Complete |
| 7 | [07-evaluation.md](./07-evaluation.md) — Datasets, evals, CI regression checks | Complete |
| 8 | [08-databricks.md](./08-databricks.md) — Databricks Free Edition comparison | Complete |
| 9 | [09-production-hardening.md](./09-production-hardening.md) — Security, rate limits, injection defence | Complete |

## Quick Local Port Map
| Service | Local URL |
| :--- | :--- |
| Frontend (`frontend/`) | `http://localhost:8100` |
| Backend API (`backend/`) | `http://localhost:8101` |
| AI Service (`ai-service/`) | `http://localhost:8102` |

> **Windows PowerShell tip:** If plain `npm` is blocked by execution policy, use `npm.cmd` instead.

*Last updated: 2026-12-26*

## Change history
- `2026-12-26` (Phase 9): Added [09-production-hardening.md](./09-production-hardening.md) covering Helmet v8, `express-rate-limit` v8, `trust proxy`, structured JSON logging, `sanitizeFilename`, magic-byte upload verification, RAG prompt-injection fences, TTL embedding cache, and final Render deployment checklist.
- `2026-12-26` (Phase 8): Added [08-databricks.md](./08-databricks.md) covering the isolated Databricks Free Edition & MLflow 3 GenAI learning track (`databricks/01_*.ipynb`–`04_*.ipynb`) and comparison with LangSmith/MongoDB Atlas.
- `2026-12-26` (Phase 7): Added [07-evaluation.md](./07-evaluation.md) covering the anonymized RAG & LangGraph agent golden dataset, LangSmith-compatible evaluators, offline CI regression gate, and optional LangSmith Cloud runner.
- `2026-12-26` (Phase 6): Added [06-langgraph-agent.md](./06-langgraph-agent.md) covering the LangGraph `StateGraph` revision planner, `MemorySaver` checkpointer, `interrupt()` / `Command(resume=...)` approval flow, retries/step limits, weak-topic memory, and `StudyPlanApprovalCard` UI.
- `2026-12-26` (Phase 5): Added [05-mcp.md](./05-mcp.md) covering the official `mcp` 2.x `MCPServer` stdio server, `ClientSession` client, `roundready://prompts` resource, CLI demo, and `McpPopover` UI.
- `2026-12-26` (Phase 4): Added [04-langchain-tools.md](./04-langchain-tools.md) covering LangChain custom `@tool` functions, Pydantic input validation, bounded loop execution, and `ToolCallsCard` UI.
- `2026-12-26` (Phase 3): Added [03-rag.md](./03-rag.md) covering in-memory file attach, extraction, section-aware chunking, Gemini embeddings, MongoDB Atlas M0 Vector Search with cosine fallback, citations, "I don't know" handling, and cascade deletion.
- `2026-12-25` (Phase 2): Added [02-prompts-tracing.md](./02-prompts-tracing.md) covering the versioned prompt registry (`remote` | `local`), rollback, TTL cache, and LangSmith tracing.
- `2026-12-25` (Phase 1): Added [01-llm-basics.md](./01-llm-basics.md) covering LLM fundamentals, auth, MongoDB persistence, streaming chat, and structured interview coaching.
- `2026-12-24` (Phase 0 conventions update): Added Tailwind CSS v4 to frontend stack overview.
- `2026-12-24` (Phase 0): Created topic guide index for RoundReady with custom local port map (`8100`/`8101`/`8102`).
