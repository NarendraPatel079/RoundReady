from fastapi.testclient import TestClient

from app.config import settings
from app.main import create_app
from app.prompts import PromptRegistry
from app.tools.coaching_tools import execute_tool_safely
from app.tools.runner import MockToolRunner


def _client(monkeypatch) -> TestClient:
    monkeypatch.setattr(settings, "internal_api_key", "test-internal-key")
    return TestClient(
        create_app(
            prompt_registry=PromptRegistry(source="local", default_ref="v1"),
            tool_runner=MockToolRunner(),
        )
    )


def test_tools_validate_and_execute_safely() -> None:
    sched = execute_tool_safely(
        "calculate_study_schedule",
        {"weak_topics": ["React Hooks", "Redis"], "hours_per_week": 6, "weeks": 2},
    )
    assert sched["ok"] is True
    assert sched["result"]["total_hours"] == 12
    assert sched["result"]["hours_per_topic"] == 6

    bad_sched = execute_tool_safely(
        "calculate_study_schedule",
        {"weak_topics": [], "hours_per_week": -5, "weeks": 2},
    )
    assert bad_sched["ok"] is False
    assert "Validation failed" in bad_sched["error"]

    readiness = execute_tool_safely(
        "score_readiness",
        {"scores": [6, 8, 7, 9], "target_score": 8},
    )
    assert readiness["ok"] is True
    assert readiness["result"]["average_score"] == 7.5
    assert readiness["result"]["gap_to_target"] == 0.5

    bad_score = execute_tool_safely(
        "score_readiness",
        {"scores": [15], "target_score": 8},
    )
    assert bad_score["ok"] is False
    assert "between 1 and 10" in bad_score["error"]

    unknown = execute_tool_safely("nonexistent_tool", {})
    assert unknown["ok"] is False
    assert "Unknown tool" in unknown["error"]


def test_tool_endpoints_auth_invoke_and_chat(monkeypatch) -> None:
    client = _client(monkeypatch)

    assert client.get("/v1/tools").status_code == 401

    catalog = client.get("/v1/tools", headers={"X-Internal-Key": "test-internal-key"})
    assert catalog.status_code == 200
    tool_names = [t["name"] for t in catalog.json()["tools"]]
    assert "calculate_study_schedule" in tool_names
    assert len(tool_names) == 4

    ok_invoke = client.post(
        "/v1/tools/invoke",
        headers={"X-Internal-Key": "test-internal-key"},
        json={
            "name": "estimate_prompt_tokens",
            "args": {"text": "Hello RoundReady interview coach", "context_budget": 1000},
        },
    )
    assert ok_invoke.status_code == 200
    assert ok_invoke.json()["result"]["fits_budget"] is True

    bad_invoke = client.post(
        "/v1/tools/invoke",
        headers={"X-Internal-Key": "test-internal-key"},
        json={
            "name": "calculate_study_schedule",
            "args": {"weak_topics": ["React"], "hours_per_week": -5},
        },
    )
    assert bad_invoke.status_code == 400
    assert "Validation failed" in bad_invoke.json()["detail"]

    chat = client.post(
        "/v1/tools/chat",
        headers={"X-Internal-Key": "test-internal-key"},
        json={"message": "Check my readiness with scores 6, 7, 8"},
    )
    assert chat.status_code == 200
    body = chat.json()
    assert body["toolCalls"][0]["name"] == "score_readiness"
    assert body["meta"]["promptKey"] == "roundready-tools-coach"
