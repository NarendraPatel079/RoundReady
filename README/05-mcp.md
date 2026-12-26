# Phase 5 — MCP (Model Context Protocol) Server & Client

## What it is
Phase 5 wraps RoundReady's 4 validated Phase 4 interview-coach tools plus a read-only prompt catalog resource (`roundready://prompts`) inside an official **MCP server** (`mcp` 2.x `MCPServer`, `stdio` JSON-RPC transport), connects a real **MCP client** (`stdio_client` + `ClientSession`) to it, and adds a compact **MCP Inspector popover** in the chat header — with zero extra ports, cloud services, or credit cards.

## Why it is used here
- **Standardized interoperability ("USB-C for AI tools"):** Any MCP client — RoundReady's own Python client, Claude Desktop, Cursor, or VS Code — discovers and invokes our tools over the exact same JSON-RPC protocol (`initialize` → `list_tools` → `call_tool`).
- **Zero duplicated logic:** `mcp_server.py` delegates directly to Phase 4's `execute_tool_safely()`, so Pydantic validation rules stay identical across LangChain, REST, and MCP.
- **Free-tier friendly:** `stdio` runs as a subprocess inside `ai-service/` — no extra Render Web Service consuming the shared 750 free instance-hour pool.

## Architecture & Flow Diagram

```mermaid
flowchart LR
    U["Browser (MCP Popover)"] -->|"GET /api/mcp/tools<br/>POST /api/mcp/call"| B["backend/ (Express 5)<br/>Auth + Zod"]
    B -->|"X-Internal-Key"| A["ai-service/ (FastAPI)<br/>/v1/mcp/tools, /v1/mcp/call"]
    A --> C["app/mcp_client.py<br/>stdio_client + ClientSession"]
    CLI["scripts/mcp_client_demo.py<br/>(or external AI IDE)"] -.->|"stdio JSON-RPC"| S
    C <-->|"stdio JSON-RPC<br/>initialize · list · call"| S["app/mcp_server.py<br/>MCPServer ('RoundReady')"]
    S --> T["app/tools/coaching_tools.py<br/>(4 validated tools)"]
    S --> R["Resource: roundready://prompts"]
```

## How the Code Works

### AI Service (`ai-service/`)
- [`ai-service/app/mcp_server.py`](../ai-service/app/mcp_server.py) — Official `mcp` 2.x `MCPServer("RoundReady")` (renamed from `FastMCP` in v1) exposing:
  - Tools: `calculate_study_schedule`, `score_readiness`, `estimate_prompt_tokens`, `generate_interview_checklist`
  - Resource: `roundready://prompts` (read-only prompt catalog metadata, no secrets)
  - Logging strictly to `sys.stderr` (never `print()` to `stdout`, which corrupts JSON-RPC frames!).
- [`ai-service/app/mcp_client.py`](../ai-service/app/mcp_client.py) — Uses `StdioServerParameters`, `stdio_client`, and `ClientSession` for `discover_mcp_capabilities()` and `call_mcp_tool()`. Forces `LANGSMITH_TRACING=false` in subprocess discovery so handshakes don't burn free LangSmith traces.
- [`ai-service/scripts/mcp_client_demo.py`](../ai-service/scripts/mcp_client_demo.py) — Standalone CLI demonstrating live MCP discovery and tool invocation.
- [`ai-service/app/main.py`](../ai-service/app/main.py) — Adds `X-Internal-Key`-protected `GET /v1/mcp/tools` and `POST /v1/mcp/call`.
- [`ai-service/tests/test_mcp.py`](../ai-service/tests/test_mcp.py) — Real end-to-end stdio integration tests (discovery, resource read, valid tool call, invalid arg error, and HTTP bridge auth).

### Backend (`backend/`)
- [`backend/src/routes/mcpRoutes.ts`](../backend/src/routes/mcpRoutes.ts) — Authenticated `GET /api/mcp/tools` and `POST /api/mcp/call` (reusing `invokeToolSchema`) mounted in [`app.ts`](../backend/src/app.ts).
- [`backend/src/phase5.test.ts`](../backend/src/phase5.test.ts) — Integration tests verifying `401` unauthenticated, live discovery proxy, and call proxy.

### Frontend (`frontend/`)
- [`frontend/src/api/mcpApi.ts`](../frontend/src/api/mcpApi.ts) — Typed client for `/api/mcp/tools` and `/api/mcp/call`.
- [`frontend/src/features/chat/McpPopover.tsx`](../frontend/src/features/chat/McpPopover.tsx) — Compact **MCP** header button opening a live inspector showing discovered tools, resources, and a 1-click **Test call** button invoking `score_readiness` over MCP stdio.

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

### 2. Standalone MCP Client CLI Demo
```powershell
cd E:\projects\ai-lesson\ai-service
.\.venv\Scripts\python -m scripts.mcp_client_demo
```
**Expected:** Connects to `RoundReady` over `stdio`, prints all 4 tool names + `roundready://prompts`, and returns exact `score_readiness` JSON (`average_score: 7.5`, `gap_to_target: 0.5`).

### 3. Test live inside RoundReady UI
1. Restart `ai-service` and `backend`.
2. Open `http://localhost:8100` → click **MCP** next to **Prompts**.
3. **Expected:** Discovers 4 tools + `roundready://prompts` over `stdio`. Click **Test call** to execute `score_readiness` live and view the JSON result.

### 4. Connect an external MCP client (optional: Cursor / Claude Desktop / VS Code)
```json
{
  "mcpServers": {
    "roundready": {
      "command": "E:\\projects\\ai-lesson\\ai-service\\.venv\\Scripts\\python.exe",
      "args": ["-m", "app.mcp_server"],
      "cwd": "E:\\projects\\ai-lesson\\ai-service"
    }
  }
}
```

### 5. Deliberate break-and-observe exercise
Call `POST http://localhost:8102/v1/mcp/call` (with `X-Internal-Key`) passing `hours_per_week: -5`:
```powershell
Invoke-RestMethod -Method Post -Uri http://localhost:8102/v1/mcp/call `
  -Headers @{"X-Internal-Key"="<your-internal-key>"} `
  -ContentType "application/json" `
  -Body '{"name":"calculate_study_schedule","args":{"weak_topics":["React"],"hours_per_week":-5}}'
```
- **Expected:** MCP returns `isError=True` with `Validation failed — hours_per_week: Input should be greater than or equal to 0.5`, translated cleanly to HTTP **`400`** by FastAPI.

## Common Errors
- **JSON-RPC parse error on `stdio`:** Usually caused by a stray `print("debug")` writing to `stdout`. Always log to `sys.stderr`.
- **`ModuleNotFoundError: app` when launching MCP server externally:** Ensure `cwd` (or `PYTHONPATH`) points to `E:\projects\ai-lesson\ai-service`.
- **Linux CI fails on `pywin32`:** `requirements.txt` guards `pywin32` with `; sys_platform == "win32"` so Linux/Render skip it cleanly.
- **Slow MCP discovery (~1–2s):** Expected on `stdio` because each call spawns a fresh Python subprocess for clean isolation.

## Trade-offs
| Decision | Upside | Downside |
| :--- | :--- | :--- |
| **`stdio` vs Streamable HTTP transport** | Zero extra ports/services, native IDE support, simple free-tier deploy | Spawns a subprocess per request (~1s overhead) |
| **Wrapping `execute_tool_safely()`** | Single source of truth for validation across REST, LangChain, and MCP | Small wrapper boilerplate per `@mcp.tool()` |
| **Read-only `roundready://prompts` resource** | Demonstrates MCP resources cleanly without exposing any secrets | Does not allow remote prompt mutations |

## Interview Questions
1. **What problem does MCP solve compared to custom function-calling wrappers?**
   It standardizes tool/resource discovery and invocation over JSON-RPC so one MCP server works across any compatible client without rewriting integration glue.
2. **What is the difference between an MCP Tool and an MCP Resource?**
   A **Tool** is a model-invoked action/computation (like `POST`); a **Resource** is read-only contextual data addressed by URI (like `GET`, e.g., `roundready://prompts`).
3. **Why must a `stdio` MCP server never call `print()` to `stdout`?**
   `stdout` is the JSON-RPC transport stream; plain text corrupts message framing and crashes the client handshake. Logs must go to `stderr`.
4. **What are the main MCP transports, and why did we pick `stdio`?**
   Common transports are `stdio` (local subprocess) and Streamable HTTP (remote network service). `stdio` fits our single free-tier `ai-service` container with zero extra ports or auth surface.
5. **What happens during an MCP client connection lifecycle?**
   Open transport → `session.initialize()` capability handshake → `list_tools()` / `list_resources()` → `call_tool()` / `read_resource()` → clean teardown via `async with`.
6. **How do you prevent validation logic from drifting between LangChain tools and MCP tools?**
   Keep the core implementation and Pydantic validation inside `app/tools/coaching_tools.py` and make `mcp_server.py` a thin protocol adapter.
7. **Why disable LangSmith tracing in the MCP discovery subprocess?**
   Discovery handshakes are health/metadata reads, not LLM calls — disabling tracing prevents wasting free-tier trace quota.
8. **Why guard `pywin32` with `; sys_platform == "win32"` in `requirements.txt`?**
   `mcp` pulls `pywin32` on Windows, which fails `pip install` on Linux CI runners and Render unless guarded by an environment marker.

## Official Doc Links
- [Model Context Protocol (MCP) Official Docs](https://modelcontextprotocol.io/introduction)
- [MCP Python SDK (`mcp` 2.x / `MCPServer`)](https://github.com/modelcontextprotocol/python-sdk)
- [MCP Architecture & Transports](https://modelcontextprotocol.io/docs/concepts/architecture)

*Last updated: 2026-12-26*

## Change history
- `2026-12-26` (Phase 5): Initial MCP guide covering `mcp` 2.x `MCPServer` stdio server, `ClientSession` client, `roundready://prompts` resource, CLI demo, `/v1/mcp/*` & `/api/mcp/*` bridges, and `McpPopover` UI.
