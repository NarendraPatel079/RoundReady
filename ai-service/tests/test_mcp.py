import pytest
from fastapi.testclient import TestClient

from app.config import settings
from app.main import create_app
from app.mcp_client import call_mcp_tool, discover_mcp_capabilities


@pytest.mark.anyio
async def test_mcp_stdio_discovery_and_tool_calls() -> None:
    caps = await discover_mcp_capabilities()

    assert caps["transport"] == "stdio"
    assert caps["serverName"] == "RoundReady"
    tool_names = [t["name"] for t in caps["tools"]]
    assert "calculate_study_schedule" in tool_names
    assert "score_readiness" in tool_names
    assert len(tool_names) == 4
    assert any(r["uri"] == "roundready://prompts" for r in caps["resources"])
    assert caps["promptCatalog"] is not None

    valid = await call_mcp_tool(
        "score_readiness",
        {"scores": [6, 8, 7, 9], "target_score": 8},
    )
    assert valid["ok"] is True
    assert valid["result"]["average_score"] == 7.5
    assert valid["result"]["gap_to_target"] == 0.5

    invalid = await call_mcp_tool(
        "calculate_study_schedule",
        {"weak_topics": ["React"], "hours_per_week": -5},
    )
    assert invalid["ok"] is False
    assert "Validation failed" in invalid["error"]


def test_mcp_http_bridge_auth(monkeypatch) -> None:
    monkeypatch.setattr(settings, "internal_api_key", "test-internal-key")
    client = TestClient(create_app())

    assert client.get("/v1/mcp/tools").status_code == 401
    res = client.post(
        "/v1/mcp/call",
        headers={"X-Internal-Key": "test-internal-key"},
        json={"name": "score_readiness", "args": {"scores": [15]}},
    )
    assert res.status_code == 400
    assert "between 1 and 10" in res.json()["detail"]
