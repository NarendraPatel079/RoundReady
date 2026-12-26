from __future__ import annotations

import copy

import pytest

from app.config import settings
from app.evals.runner import (
    load_eval_dataset,
    run_langsmith_evaluations,
    run_local_evaluations,
)


def test_eval_dataset_passes_regression_thresholds() -> None:
    report = run_local_evaluations(rag_min_score=0.85, agent_min_score=1.0)
    assert report["caseCount"] == 11
    assert report["ragScore"] == 1.0
    assert report["agentScore"] == 1.0
    assert report["passed"] is True


def test_broken_rag_grounding_trips_regression_gate() -> None:
    dataset = copy.deepcopy(load_eval_dataset())
    for case in dataset:
        if case["id"] == "rag-missing-graphql":
            case["inputs"]["simulatedAnswer"] = "Apollo Federation uses subgraphs and a router."

    report = run_local_evaluations(dataset=dataset, rag_min_score=0.95, agent_min_score=1.0)
    assert report["ragScore"] < 0.95
    assert report["passed"] is False


def test_langsmith_runner_requires_api_key(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "langsmith_api_key", "")
    monkeypatch.delenv("LANGSMITH_API_KEY", raising=False)
    with pytest.raises(RuntimeError, match="LANGSMITH_API_KEY"):
        run_langsmith_evaluations(dataset_name="roundready-eval-test")
