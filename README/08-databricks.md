# 08 — Databricks Free Edition (Isolated Learning Track)

## What It Is
**Databricks Free Edition** is a free, no-credit-card, serverless-compute learning tier replacing the legacy Community Edition. Combined with **MLflow 3 GenAI**, it bundles:
- **MLflow Tracing (`@mlflow.trace`):** OpenTelemetry-compatible nested span tracing for LLM/RAG steps.
- **MLflow Prompt Registry (`mlflow.genai.register_prompt` / `load_prompt` / `set_prompt_alias`):** Versioned prompt management with aliases like `@prod` (backed by **Unity Catalog**).
- **MLflow GenAI Evaluation (`mlflow.genai.evaluate` + `@mlflow.genai.scorer`):** Dataset-driven evaluation logging metrics and per-row traces side-by-side.
- **Mosaic AI Vector Search (AI Search):** Delta-table-synced vector indexing inside Unity Catalog.

## Why It Is Used Here (Strictly Isolated!)
Per **Hard Rule 6** in `AGENTS.md`, RoundReady's live application **does not depend on Databricks**. Free Edition has serverless fair-usage shutdowns, restricted outbound internet, and tight vector-search quotas. Putting these 4 standalone notebooks in `databricks/` lets you learn the enterprise Databricks/MLflow stack hands-on and compare it directly against our live **LangSmith + MongoDB Atlas M0** architecture — without putting production reliability at risk.

## Architecture / Flow Diagram

```mermaid
flowchart LR
    subgraph Live["Live RoundReady App (Unchanged)"]
        L1["LangSmith Tracing<br/>(@traceable)"]
        L2["LangSmith Prompt Hub<br/>(+ local JSON fallback)"]
        L3["LangSmith Evaluation<br/>(+ offline CI gate)"]
        L4["MongoDB Atlas M0<br/>($vectorSearch + cosine fallback)"]
    end

    subgraph Track["Isolated Learning Track (databricks/)"]
        D1["01_mlflow_tracing.ipynb<br/>(@mlflow.trace)"]
        D2["02_prompt_registry.ipynb<br/>(register_prompt / @prod alias)"]
        D3["03_genai_evaluation.ipynb<br/>(mlflow.genai.evaluate + @scorer)"]
        D4["04_vector_search.ipynb<br/>(Delta table + cosine fallback)"]
    end

    L1 <-.->|"Concept parity"| D1
    L2 <-.->|"Concept parity"| D2
    L3 <-.->|"Concept parity"| D3
    L4 <-.->|"Concept parity"| D4
```

## How the Code Works

- [databricks/01_mlflow_tracing.ipynb](../databricks/01_mlflow_tracing.ipynb): Nested `@mlflow.trace` spans (`retrieve_notes` → `build_grounded_prompt` → `chat_pipeline`) with trace tags matching Phase 2 (`prompt_key`, `prompt_version`, `rag_grounded`).
- [databricks/02_prompt_registry.ipynb](../databricks/02_prompt_registry.ipynb): Registers `v1` and `v2`, switches `@prod` alias, demonstrates rollback (`v2` → `v1`), and falls back automatically to a local dict if Unity Catalog permissions are unavailable.
- [databricks/03_genai_evaluation.ipynb](../databricks/03_genai_evaluation.ipynb): Runs the anonymized RoundReady RAG + Agent golden scenarios through `mlflow.genai.evaluate()` with a zero-cost deterministic `@scorer`.
- [databricks/04_vector_search.ipynb](../databricks/04_vector_search.ipynb): Writes study-note chunks to a Delta table on Spark (pandas locally), documents the **Delta Sync** index setup (noting **no Direct Vector Access** on Free Edition), and runs pre-filtered cosine similarity (`user_id` + `chat_id`) with an isolation assertion.
- [databricks/validate_notebooks.py](../databricks/validate_notebooks.py): Offline validator verifying nbformat v4 JSON and Python AST syntax across every code cell.

## Side-by-Side Comparison: RoundReady Live Stack vs Databricks Free Edition

| Capability | RoundReady Live Stack | Databricks Free Edition + MLflow 3 |
| :--- | :--- | :--- |
| **Tracing** | LangSmith `@traceable` | MLflow `@mlflow.trace` (OpenTelemetry-compatible) |
| **Prompt Registry** | LangSmith Prompt Hub (`commit_tags`) + `local_prompts.json` fallback | Unity Catalog Prompt Registry (`set_prompt_alias`) + local dict fallback |
| **Evaluation** | `langsmith.evaluate()` + offline CI gate (`scripts/run_evals.py`) | `mlflow.genai.evaluate()` + `@scorer` |
| **Vector Search** | MongoDB Atlas M0 `$vectorSearch` (512 MB, 3 indexes) + cosine fallback | AI Search (1 endpoint, 1 search unit, **Delta Sync only — no Direct Vector Access**) |
| **Compute / Runtime** | Render Free Web Services (cold starts 30–60s) | Serverless notebooks only (fair-usage auto-shutdown) |
| **Best fit** | Lightweight full-stack web apps with per-user CRUD | Enterprise data/ML lakehouse, governance, batch pipelines |
| **Vendor lock-in** | Swappable provider interfaces + local fallbacks | High for Unity Catalog / Delta Sync; low for open-source MLflow |

## How to Run and Test

### Local syntax validation (offline)
```powershell
Set-Location E:\projects\ai-lesson\ai-service
.\.venv\Scripts\python ..\databricks\validate_notebooks.py
```

**Expected result:** All 4 notebooks report `[OK]` with zero syntax errors.

### Running inside Databricks Free Edition
1. Sign up/in to **Databricks Free Edition** (free, no credit card).
2. Open **Workspace → Import** and upload `databricks/01_mlflow_tracing.ipynb` through `04_vector_search.ipynb`.
3. Select the default **Serverless** compute and click **Run all** on each notebook.
4. Inspect results under **Experiments → Traces** and **Catalog**.

### Deliberate Break-and-Observe Exercise
In `02_prompt_registry.ipynb`, try loading a nonexistent alias (`prompts:/workspace.default.roundready_rag_coach@does_not_exist`) — observe the exception is caught cleanly and the notebook falls back to `local_fallback` (`v1`) instead of crashing.
In `04_vector_search.ipynb`, remove the `user_id` filter in `search_chunks_for_user` temporarily and re-run — the `assert all(h['file_name'] != 'secret.md' ...)` check **immediately catches** Bob's private chunk leaking into Alice's search results!

## Common Errors
- **Fair-usage shutdown:** Databricks Free Edition shuts down serverless compute automatically when daily/monthly quotas are hit — wait for quota reset and re-run.
- **`Direct Vector Access` unavailable:** Free Edition only supports **Delta Sync** indexes (1 endpoint, 1 search unit); keep the Delta table + cosine fallback pattern shown in notebook `04`.
- **Unity Catalog permission errors (`CREATE FUNCTION` / `MANAGE`):** Prompt Registry requires UC catalog permissions. Notebook `02` handles this via its local fallback.
- **Outbound network blocked:** Free Edition restricts egress to trusted domains; all 4 notebooks run self-contained with inline sample data.

## Trade-offs
| Decision | Upside | Trade-off |
| :--- | :--- | :--- |
| **Keep Databricks strictly in `databricks/`** | Live app stays fast, simple, and free of Free Edition quota shutdowns | You maintain two conceptual tracks (LangSmith for live app, MLflow for learning) |
| **Deterministic `@scorer` instead of LLM-as-a-judge** | Zero paid API calls, reproducible results inside Free Edition | Does not grade nuanced prose style like a live judge model |
| **Inline sample data & cosine fallback** | Works offline and under restricted egress/endpoint quotas | Toy embedding dimensions rather than real 768d Gemini embeddings |

## Interview Questions
1. **Why keep Databricks separate from the live RoundReady application?**
   Databricks Free Edition runs serverless notebooks with fair-usage shutdowns, outbound egress limits, and tight AI Search quotas — great for learning and batch experiments, risky as a live web-app runtime dependency.
2. **How does MLflow 3 Tracing compare with LangSmith Tracing?**
   Both record nested spans, inputs, outputs, latency, and tags. MLflow 3 is open-source and OpenTelemetry-compatible (self-hostable or Databricks-managed), whereas LangSmith integrates natively with LangChain/LangGraph Cloud.
3. **What is the difference between a prompt `tag` in LangSmith and an `alias` in MLflow?**
   Both are movable pointers (e.g., `prod`) pointing to an immutable prompt version so you can promote or roll back without redeploying code.
4. **Why does Databricks Prompt Registry use 3-level names (`catalog.schema.name`)?**
   It stores prompts as governed assets inside **Unity Catalog**, enabling role-based access control (`MANAGE`, `EXECUTE`), auditing, and cross-workspace governance.
5. **What is the difference between Delta Sync and Direct Vector Access in Mosaic AI Search?**
   Delta Sync automatically indexes embeddings from a Unity Catalog Delta table, while Direct Vector Access lets you upsert vectors directly via API. Databricks Free Edition only supports Delta Sync (1 endpoint, 1 search unit).
6. **When would you pick MongoDB Atlas Vector Search over Databricks AI Search?**
   Pick MongoDB Atlas when vectors live right beside user-facing CRUD data (chats, files, auth) for low-latency web apps; pick Databricks AI Search when you already have huge Delta Lakehouse tables and enterprise governance needs.
7. **Why pre-filter by `user_id` and `chat_id` before ranking vector results?**
   Pre-filtering guarantees multi-tenant data isolation — otherwise another user's higher-scoring chunk can leak into the top-K results and into the LLM prompt.
8. **What is the value of running the exact same golden dataset in both LangSmith and MLflow?**
   It creates an apples-to-apples comparison of platform ergonomics, trace UX, governance, and evaluation APIs without changing the underlying problem being measured.

## Official Doc Links
- [Databricks Free Edition Overview & Limitations](https://docs.databricks.com/aws/en/getting-started/free-edition)
- [MLflow 3 GenAI Evaluation](https://mlflow.org/docs/latest/genai/eval-monitor/)
- [MLflow 3 Prompt Registry](https://mlflow.org/docs/latest/genai/prompt-registry/)
- [MLflow 3 Tracing](https://mlflow.org/docs/latest/genai/tracing/)
- [Mosaic AI Vector Search](https://docs.databricks.com/aws/en/generative-ai/vector-search)

*Last updated: 2026-12-26*

## Change history
- `2026-12-26` (Phase 8): Created isolated Databricks Free Edition learning track (`databricks/01_*.ipynb` through `04_*.ipynb`, `validate_notebooks.py`) and side-by-side comparison guide with zero live-app dependency.
