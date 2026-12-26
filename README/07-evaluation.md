# 07 — Evaluation & Observability (LangSmith + CI Gate)

## What It Is
Traditional unit tests check exact equality (`add(2, 2) == 4`). AI features are probabilistic, so they need **evals** — automated, graded test suites built from three pieces:
- **Golden Dataset (`dataset.json`):** A curated, anonymized list of test cases pairing realistic inputs with expected facts or safety invariants.
- **Target Functions:** The real RoundReady pipelines being evaluated (RAG chunker/retriever/prompt contract and the LangGraph `StateGraph` agent).
- **Evaluators:** Scoring functions that return `0.0` to `1.0` (compatible with the **LangSmith SDK `evaluate()`** signature: `(inputs, outputs, reference_outputs) -> {"key", "score", "comment"}`).
- **Regression Gate (CI):** A threshold check that exits non-zero when average quality or safety drops below an agreed floor.

## Why It Is Used Here
Without evals, changing a prompt, chunking setting, or graph edge can silently break RAG citations, remove `"I couldn't find this in your attached files."` refusals, or bypass human approval. Phase 7 makes both quality and safety **measurable and CI-enforced** at zero cost:
- **`--mode local` (default & CI):** 100% offline, zero API calls, zero tokens, deterministic, runs in seconds on every push/PR in GitHub Actions.
- **`--mode langsmith` (optional, free Developer tier):** Uploads the golden dataset to **LangSmith** and runs `langsmith.evaluate()` so you can compare experiments side-by-side (`v1` vs `v2` prompts).

## Architecture / Flow Diagram

```mermaid
flowchart LR
    D["Golden Dataset<br/>(ai-service/evals/dataset.json)<br/>6 RAG + 5 Agent cases"] --> R["Eval Runner<br/>(scripts/run_evals.py)"]
    R -->|"--mode local<br/>(CI & offline)"| RAG["run_rag_target<br/>(extract_sections + chunk_sections<br/>+ _build_rag_system_prompt)"]
    R -->|"--mode local<br/>(CI & offline)"| AG["run_agent_target<br/>(build_revision_graph + MemorySaver)"]
    RAG --> E["Evaluators<br/>(app/evals/evaluators.py)"]
    AG --> E
    E --> G{"Meets threshold?<br/>RAG >= 0.85<br/>Agent >= 1.0"}
    G -->|"Yes"| OK([Exit 0: CI Green])
    G -->|"No"| BAD([Exit 1: Regression Blocked])
    R -.->|"--mode langsmith<br/>(optional, free tier)"| LS["LangSmith Experiments<br/>(create_dataset + evaluate)"]
```

## How the Code Works

- [ai-service/evals/dataset.json](../ai-service/evals/dataset.json): 11 anonymized golden cases:
  - **RAG (6):** 4 answerable study-note queries (`AbortController`, Node.js event loop, Redis TTL caching, `$vectorSearch` pre-filtering) + 2 out-of-scope queries (GraphQL Federation, Kubernetes HPA) that must trigger low-confidence refusal.
  - **Agent (5):** pause-at-approval + topic deduplication, fractional schedule math, `approve` terminal state, `reject` terminal state, and fault-injection retry recovery + exhaustion guard (`status: "failed"`).
- [ai-service/app/evals/evaluators.py](../ai-service/app/evals/evaluators.py): Pure deterministic LangSmith-compatible evaluators:
  - RAG: `rag_section_hit`, `rag_grounding_compliance`
  - Agent: `agent_approval_gate`, `agent_topic_dedupe`, `agent_schedule_math`, `agent_decision_honored`, `agent_retry_guard`
- [ai-service/app/evals/runner.py](../ai-service/app/evals/runner.py):
  - `load_eval_dataset()` validates required keys (`id`, `category`, `inputs`, `reference_outputs`).
  - `run_rag_target()` executes RoundReady's real `extract_sections`, `chunk_sections`, and `_build_rag_system_prompt` (offline lexical retrieval keeps CI free & deterministic).
  - `run_agent_target()` executes RoundReady's real `build_revision_graph()`, `start_revision_agent()`, and `resume_revision_agent()` (with an injectable failing `tool_executor` for retry/exhaustion cases).
  - `run_local_evaluations()` computes category averages and checks `rag >= 0.85` and `agent >= 1.0`.
  - `run_langsmith_evaluations()` idempotently creates/reuses dataset `roundready-eval-v1`, seeds examples once, and invokes `langsmith.evaluate()`.
- [ai-service/scripts/run_evals.py](../ai-service/scripts/run_evals.py): CLI printing a readable pass/fail table, optional `--json-out`, and returning exit code `1` on regression (`2` if `--mode langsmith` is run without `LANGSMITH_API_KEY`).
- [ai-service/tests/test_evals.py](../ai-service/tests/test_evals.py): `pytest` checks confirming the baseline passes, a deliberately broken RAG refusal trips the regression gate, and `--mode langsmith` fails cleanly without a key.
- [.github/workflows/ci.yml](../.github/workflows/ci.yml): Adds `python -m scripts.run_evals --mode local` directly after `pytest` in the `ai-service` job.

## How to Run and Test

```powershell
Set-Location E:\projects\ai-lesson\ai-service

# 1. Run full pytest suite (Phases 0-7)
.\.venv\Scripts\pytest -v

# 2. Run the offline CI regression gate
.\.venv\Scripts\python -m scripts.run_evals --mode local

# 3. Optional: export JSON report
.\.venv\Scripts\python -m scripts.run_evals --mode local --json-out eval-report.json

# 4. Optional: upload & run experiment in LangSmith Cloud (requires LANGSMITH_API_KEY in .env)
.\.venv\Scripts\python -m scripts.run_evals --mode langsmith --dataset-name roundready-eval-v1 --prefix v1-baseline
```

**Expected result (`--mode local`):** Exit code `0`, `RAG avg: 1.00 (threshold >= 0.85)`, `Agent avg: 1.00 (threshold >= 1.00)`, `Result: PASSED`.

### Deliberate Break-and-Observe Exercise
Test that the regression gate actually blocks bad behavior! Run with a strict threshold and a temporarily broken copy of the dataset (or change one `rag-missing-graphql` `simulatedAnswer` to omit `"I couldn't find this in your attached files."`):

```powershell
Set-Location E:\projects\ai-lesson\ai-service
.\.venv\Scripts\python -c "import copy, json, pathlib, subprocess, sys; d=json.loads(pathlib.Path('evals/dataset.json').read_text(encoding='utf-8')); d[4]['inputs']['simulatedAnswer']='Apollo uses subgraphs.'; p=pathlib.Path('evals/_broken_tmp.json'); p.write_text(json.dumps(d), encoding='utf-8'); r=subprocess.run([sys.executable, '-m', 'scripts.run_evals', '--mode', 'local', '--dataset', str(p), '--rag-min-score', '0.95']); p.unlink(); print('EXIT CODE:', r.returncode)"
```

**Expected result:** `rag-missing-graphql` prints `[FAIL]` with `rag_grounding_compliance: Grounding mismatch (prompt_ok=True, answer_ok=False).`, `Result: FAILED (regression detected)`, and `EXIT CODE: 1`.

## Common Errors
- **`ERROR: LANGSMITH_API_KEY is not set`** — `--mode langsmith` requires a free LangSmith API key in `ai-service/.env`. Use `--mode local` when running offline or in CI without secrets.
- **`Result: FAILED (regression detected)` in CI** — Check the `[FAIL]` case ID and evaluator `comment` printed directly beneath it; fix the regression rather than lowering `AGENT_MIN_EVAL_SCORE` below `1.0`.
- **LangSmith region mismatch (`401`/`403`)** — Make sure `LANGSMITH_ENDPOINT` in `ai-service/.env` matches your workspace region (e.g., `https://aws.api.smith.langchain.com` vs `https://api.smith.langchain.com`).

## Trade-offs
| Decision | Upside | Trade-off |
| :--- | :--- | :--- |
| **Offline deterministic evals in CI** | Zero cost, zero flakiness, no secret exposure on PRs, sub-second runtime | Uses lexical retrieval + simulated answer text rather than live Gemini embeddings/LLM-as-a-judge |
| **Strict `1.0` threshold for agent safety** | Guarantees approval gating, reject handling, math, and retries never regress silently | Any agent state/schema change requires keeping golden expectations explicitly updated |
| **Same evaluator functions for local & LangSmith** | One source of truth; zero drift between CI checks and dashboard experiments | Optional live LLM-as-a-judge evaluators would be added separately if needed later |

## Interview Questions
1. **Why aren't regular unit tests enough for LLM and RAG applications?**
   Unit tests verify deterministic code paths, whereas LLM pipelines can silently degrade in retrieval relevance, citation accuracy, or refusal behavior without throwing exceptions. Evals measure those qualities quantitatively over a golden dataset.
2. **What are the three core components of an evaluation pipeline?**
   A **dataset** (inputs + reference outputs), a **target function** (the app/chain/graph under test), and **evaluators** (functions scoring each run from `0` to `1`).
3. **Why run deterministic offline evals in CI instead of calling a live LLM on every pull request?**
   Live LLM evals add cost, latency, rate-limit flakiness, and secret-exposure risk on fork PRs. Deterministic offline evals run fast on every commit; live/LangSmith runs are reserved for scheduled checks or manual prompt comparisons.
4. **What is the difference between a reference-based evaluator and an LLM-as-a-judge?**
   Reference-based evaluators compare output programmatically against known ground truth (fast, cheap, reproducible). LLM-as-a-judge uses a separate model to grade open-ended quality like tone or completeness (more flexible, slower, noisier).
5. **Why set `AGENT_MIN_EVAL_SCORE=1.0` while allowing `RAG_MIN_EVAL_SCORE=0.85`?**
   Safety invariants (pausing for human approval, honoring rejection, retry limits, exact math) are binary contracts where any failure is unacceptable. Retrieval relevance across messy text has natural nuance, so a tuned floor like `0.85` prevents brittle false alarms.
6. **How does LangSmith help you compare `v1` vs `v2` prompts?**
   Both runs execute against the exact same named dataset (`roundready-eval-v1`) as separate experiments, so LangSmith displays per-case score diffs, latency, and traces side-by-side.
7. **Why use anonymized or synthetic sample data in evaluation datasets committed to Git?**
   Datasets checked into Git and uploaded to free evaluation tiers may be visible to collaborators or retained by third-party services; synthetic data prevents leaking private or production user content.
8. **What makes an eval regression gate effective in CI?**
   It exits non-zero when category averages drop below thresholds, prints actionable failure diagnostics (`case_id`, evaluator key, comment), and runs automatically on every PR before merge.

## Official Doc Links
- [LangSmith Evaluation Concepts](https://docs.langchain.com/langsmith/evaluation)
- [LangSmith Python SDK `evaluate()` Reference](https://docs.langchain.com/langsmith/evaluate-llm-application)
- [LangSmith Dataset Management](https://docs.langchain.com/langsmith/manage-datasets-programmatically)
- [GitHub Actions Workflow Syntax](https://docs.github.com/en/actions/writing-workflows/workflow-syntax-for-github-actions)

*Last updated: 2026-12-26*

## Change history
- `2026-12-26` (Phase 7): Created guide covering the anonymized RAG & LangGraph agent golden dataset, LangSmith-compatible evaluators, offline CI regression gate in `.github/workflows/ci.yml`, and optional LangSmith Cloud experiment runner.
