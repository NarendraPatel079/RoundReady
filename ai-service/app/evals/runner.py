from __future__ import annotations

import json
import os
import re
from pathlib import Path
from typing import Any

from langgraph.checkpoint.memory import MemorySaver

from app.agent.graph import build_revision_graph, resume_revision_agent, start_revision_agent
from app.config import settings
from app.evals.evaluators import AGENT_EVALUATORS, RAG_EVALUATORS
from app.main import _build_rag_system_prompt
from app.prompts import PROMPT_RAG_COACH, get_prompt_registry
from app.rag.chunker import chunk_sections
from app.rag.extractors import extract_sections
from app.schemas import RetrievedChunk
from app.tools.coaching_tools import execute_tool_safely

DEFAULT_DATASET_PATH = Path(__file__).resolve().parents[2] / "evals" / "dataset.json"
_STOP_WORDS = {
    "a", "an", "and", "are", "by", "do", "for", "from", "how", "i", "in", "is",
    "it", "me", "my", "of", "on", "or", "should", "the", "to", "what", "when", "why",
}
_MIN_LEXICAL_SCORE = 0.25


def load_eval_dataset(dataset_path: Path | None = None) -> list[dict[str, Any]]:
    path = dataset_path or DEFAULT_DATASET_PATH
    data = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(data, list) or not data:
        raise ValueError(f"Evaluation dataset at {path} must be a non-empty JSON list.")
    for item in data:
        for required_key in ("id", "category", "inputs", "reference_outputs"):
            if required_key not in item:
                raise ValueError(f"Eval case missing required key '{required_key}': {item}")
    return data


def _tokenize(text: str) -> set[str]:
    words = re.findall(r"[a-z0-9]+", text.lower())
    return {w for w in words if len(w) > 1 and w not in _STOP_WORDS}


def run_rag_target(inputs: dict[str, Any]) -> dict[str, Any]:
    """Deterministic offline RAG target reusing RoundReady's real extractor, chunker & prompt builder."""
    file_name = str(inputs["fileName"])
    document_text = str(inputs["documentText"])
    query = str(inputs["query"])

    sections = extract_sections(file_name, document_text.encode("utf-8"))
    chunks = chunk_sections(
        sections,
        chunk_size=settings.rag_chunk_size,
        chunk_overlap=settings.rag_chunk_overlap,
    )

    query_tokens = _tokenize(query)
    scored: list[tuple[float, str, str]] = []
    for chunk in chunks:
        chunk_tokens = _tokenize(f"{chunk.section} {chunk.text}")
        overlap = len(query_tokens & chunk_tokens)
        score = overlap / len(query_tokens) if query_tokens else 0.0
        scored.append((round(score, 4), chunk.section, chunk.text))

    scored.sort(key=lambda item: item[0], reverse=True)
    top_score, top_section, top_text = scored[0] if scored else (0.0, None, "")
    low_confidence = top_score < _MIN_LEXICAL_SCORE

    context_chunks = (
        []
        if low_confidence
        else [
            RetrievedChunk(
                file_name=file_name,
                section=str(top_section),
                text=top_text,
                score=top_score,
            )
        ]
    )

    base_prompt = get_prompt_registry().get_prompt(PROMPT_RAG_COACH).system_prompt
    system_prompt = _build_rag_system_prompt(base_prompt, context_chunks, low_confidence)

    return {
        "top_section": None if low_confidence else top_section,
        "top_score": top_score,
        "low_confidence": low_confidence,
        "system_prompt": system_prompt,
        "answer": str(inputs.get("simulatedAnswer", "")),
    }


def run_agent_target(inputs: dict[str, Any]) -> dict[str, Any]:
    """Runs RoundReady's real LangGraph revision graph offline with MemorySaver."""
    scenario = str(inputs.get("scenario", "start_only"))
    weak_topics = list(inputs.get("weak_topics", []))
    hours_per_week = float(inputs.get("hours_per_week", 6.0))
    weeks = int(inputs.get("weeks", 2))
    max_retries = int(inputs.get("max_retries", 2))
    max_steps = int(inputs.get("max_steps", 8))

    if scenario == "retry_recovery":
        fail_times = int(inputs.get("fail_times", 1))
        state = {"calls": 0}

        def flaky_executor(name: str, args: dict[str, Any]) -> dict[str, Any]:
            state["calls"] += 1
            if state["calls"] <= fail_times:
                return {"ok": False, "error": "Transient simulated tool failure."}
            return execute_tool_safely(name, args)

        flaky_graph = build_revision_graph(checkpointer=MemorySaver(), tool_executor=flaky_executor)
        recovered = start_revision_agent(
            user_id="eval-user",
            weak_topics=weak_topics,
            hours_per_week=hours_per_week,
            weeks=weeks,
            max_retries=max_retries,
            max_steps=max_steps,
            compiled_graph=flaky_graph,
        )

        def always_fail(_name: str, _args: dict[str, Any]) -> dict[str, Any]:
            return {"ok": False, "error": "Permanent simulated tool failure."}

        fail_graph = build_revision_graph(checkpointer=MemorySaver(), tool_executor=always_fail)
        exhausted = start_revision_agent(
            user_id="eval-user",
            weak_topics=weak_topics,
            hours_per_week=hours_per_week,
            weeks=weeks,
            max_retries=max_retries,
            max_steps=max_steps,
            compiled_graph=fail_graph,
        )
        return {**recovered, "exhausted_status": exhausted["status"]}

    graph = build_revision_graph(checkpointer=MemorySaver())
    paused = start_revision_agent(
        user_id="eval-user",
        weak_topics=weak_topics,
        hours_per_week=hours_per_week,
        weeks=weeks,
        max_retries=max_retries,
        max_steps=max_steps,
        compiled_graph=graph,
    )

    if scenario == "start_and_resume":
        decision = "approve" if inputs.get("decision") == "approve" else "reject"
        resumed = resume_revision_agent(
            thread_id=paused["threadId"],
            decision=decision,
            feedback=inputs.get("feedback"),
            compiled_graph=graph,
        )
        return {**resumed, "paused_before_resume": paused["status"] == "awaiting_approval"}

    return paused


def run_local_evaluations(
    *,
    dataset: list[dict[str, Any]] | None = None,
    dataset_path: Path | None = None,
    rag_min_score: float = 0.85,
    agent_min_score: float = 1.0,
) -> dict[str, Any]:
    cases = dataset if dataset is not None else load_eval_dataset(dataset_path)
    results: list[dict[str, Any]] = []
    rag_scores: list[float] = []
    agent_scores: list[float] = []

    for case in cases:
        category = case["category"]
        if category == "rag":
            outputs = run_rag_target(case["inputs"])
            evaluators = RAG_EVALUATORS
        elif category == "agent":
            outputs = run_agent_target(case["inputs"])
            evaluators = AGENT_EVALUATORS
        else:
            raise ValueError(f"Unsupported eval category: {category!r}")

        eval_results = [fn(case["inputs"], outputs, case["reference_outputs"]) for fn in evaluators]
        case_avg = sum(float(r["score"]) for r in eval_results) / len(eval_results)
        if category == "rag":
            rag_scores.append(case_avg)
        else:
            agent_scores.append(case_avg)

        results.append(
            {
                "id": case["id"],
                "category": category,
                "score": round(case_avg, 4),
                "evaluators": eval_results,
            }
        )

    rag_avg = round(sum(rag_scores) / len(rag_scores), 4) if rag_scores else 1.0
    agent_avg = round(sum(agent_scores) / len(agent_scores), 4) if agent_scores else 1.0
    passed = rag_avg >= rag_min_score and agent_avg >= agent_min_score

    return {
        "mode": "local",
        "passed": passed,
        "thresholds": {"rag": rag_min_score, "agent": agent_min_score},
        "ragScore": rag_avg,
        "agentScore": agent_avg,
        "caseCount": len(results),
        "results": results,
    }


def _unified_target(inputs: dict[str, Any]) -> dict[str, Any]:
    if inputs.get("_category") == "rag":
        return run_rag_target(inputs)
    return run_agent_target(inputs)


def _unified_evaluator(
    inputs: dict[str, Any],
    outputs: dict[str, Any],
    reference_outputs: dict[str, Any],
) -> list[dict[str, Any]]:
    evaluators = RAG_EVALUATORS if inputs.get("_category") == "rag" else AGENT_EVALUATORS
    return [fn(inputs, outputs, reference_outputs) for fn in evaluators]


def run_langsmith_evaluations(
    *,
    dataset_name: str = "roundready-eval-v1",
    experiment_prefix: str = "roundready-baseline",
    dataset_path: Path | None = None,
) -> dict[str, Any]:
    api_key = settings.langsmith_api_key or os.environ.get("LANGSMITH_API_KEY", "")
    if not api_key:
        raise RuntimeError(
            "LANGSMITH_API_KEY is not set. Add it to ai-service/.env or run with --mode local."
        )

    from langsmith import Client, evaluate

    client = Client(api_key=api_key, api_url=settings.langsmith_endpoint)
    cases = load_eval_dataset(dataset_path)

    if client.has_dataset(dataset_name=dataset_name):
        dataset = client.read_dataset(dataset_name=dataset_name)
    else:
        dataset = client.create_dataset(
            dataset_name=dataset_name,
            description="RoundReady anonymized RAG grounding & LangGraph agent safety suite.",
        )

    existing_examples = list(client.list_examples(dataset_id=dataset.id, limit=1))
    if not existing_examples:
        client.create_examples(
            dataset_id=dataset.id,
            examples=[
                {
                    "inputs": {**c["inputs"], "_category": c["category"]},
                    "outputs": c["reference_outputs"],
                    "metadata": {"case_id": c["id"], "category": c["category"]},
                }
                for c in cases
            ],
        )

    experiment = evaluate(
        _unified_target,
        data=dataset_name,
        evaluators=[_unified_evaluator],
        experiment_prefix=experiment_prefix,
        client=client,
    )
    return {
        "mode": "langsmith",
        "datasetName": dataset_name,
        "experimentName": experiment.experiment_name,
        "caseCount": len(cases),
    }
