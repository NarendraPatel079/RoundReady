from fastapi.testclient import TestClient
from langgraph.checkpoint.memory import MemorySaver

from app.agent import build_revision_graph, resume_revision_agent, start_revision_agent
from app.config import settings
from app.main import create_app


def test_agent_pauses_for_approval_and_approves() -> None:
    graph = build_revision_graph(checkpointer=MemorySaver())

    paused = start_revision_agent(
        user_id="u1",
        weak_topics=["React Hooks", "redis", "React Hooks"],
        hours_per_week=6,
        weeks=2,
        compiled_graph=graph,
    )
    assert paused["status"] == "awaiting_approval"
    assert paused["weakTopics"] == ["React Hooks", "redis"]
    assert paused["draftPlan"]["total_hours"] == 12
    assert "validate_and_analyze" in paused["nodeTrace"]
    assert "draft_plan" in paused["nodeTrace"]

    approved = resume_revision_agent(
        thread_id=paused["threadId"],
        decision="approve",
        compiled_graph=graph,
    )
    assert approved["status"] == "approved"
    assert "finalize_plan" in approved["nodeTrace"]
    assert "12-hour" in approved["summary"]


def test_agent_reject_path_does_not_approve() -> None:
    graph = build_revision_graph(checkpointer=MemorySaver())
    paused = start_revision_agent(
        user_id="u1",
        weak_topics=["Express 5"],
        hours_per_week=4,
        weeks=1,
        compiled_graph=graph,
    )
    rejected = resume_revision_agent(
        thread_id=paused["threadId"],
        decision="reject",
        feedback="Too many hours this week",
        compiled_graph=graph,
    )
    assert rejected["status"] == "rejected"
    assert "unchanged" in rejected["summary"]
    assert "Too many hours" in rejected["summary"]


def test_agent_retries_then_succeeds_and_respects_max_retries() -> None:
    calls = {"n": 0}

    def flaky_tool(name: str, args: dict):
        calls["n"] += 1
        if calls["n"] == 1:
            return {"ok": False, "error": "Transient tool error"}
        return {"ok": True, "result": {"total_hours": 6, "weekly_plan": []}}

    flaky_graph = build_revision_graph(checkpointer=MemorySaver(), tool_executor=flaky_tool)
    ok = start_revision_agent(
        user_id="u1",
        weak_topics=["MongoDB"],
        hours_per_week=6,
        weeks=1,
        max_retries=2,
        compiled_graph=flaky_graph,
    )
    assert ok["status"] == "awaiting_approval"
    assert ok["attempts"] == 2

    def always_fail(name: str, args: dict):
        return {"ok": False, "error": "Always broken"}

    fail_graph = build_revision_graph(checkpointer=MemorySaver(), tool_executor=always_fail)
    failed = start_revision_agent(
        user_id="u1",
        weak_topics=["MongoDB"],
        hours_per_week=6,
        weeks=1,
        max_retries=2,
        max_steps=8,
        compiled_graph=fail_graph,
    )
    assert failed["status"] == "failed"
    assert failed["attempts"] == 3


def test_agent_http_endpoints_and_unknown_thread(monkeypatch) -> None:
    monkeypatch.setattr(settings, "internal_api_key", "test-internal-key")
    client = TestClient(create_app())

    assert client.post("/v1/agent/plan/start", json={}).status_code == 401

    started = client.post(
        "/v1/agent/plan/start",
        headers={"X-Internal-Key": "test-internal-key"},
        json={"user_id": "u1", "weak_topics": ["RAG"], "hours_per_week": 5, "weeks": 2},
    )
    assert started.status_code == 200
    assert started.json()["status"] == "awaiting_approval"

    missing = client.post(
        "/v1/agent/plan/resume",
        headers={"X-Internal-Key": "test-internal-key"},
        json={"thread_id": "does-not-exist", "decision": "approve"},
    )
    assert missing.status_code == 404
