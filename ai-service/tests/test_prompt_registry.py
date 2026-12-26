from types import SimpleNamespace

from fastapi.testclient import TestClient

from app.config import settings
from app.llm.mock import MockLLMProvider
from app.main import create_app
from app.prompts import PROMPT_COACH, PromptRegistry


class _FakeRemoteClient:
    def __init__(self, template: str | None = None, should_fail: bool = False) -> None:
        self.template = template
        self.should_fail = should_fail
        self.calls = 0

    def pull_prompt(self, identifier: str):
        self.calls += 1
        if self.should_fail:
            raise RuntimeError(f"Remote hub unreachable for {identifier}")
        return SimpleNamespace(
            messages=[
                SimpleNamespace(
                    type="system",
                    prompt=SimpleNamespace(template=self.template),
                )
            ]
        )


def test_local_versioning_and_rollback() -> None:
    v1_registry = PromptRegistry(source="local", default_ref="v1")
    v2_registry = PromptRegistry(source="local", default_ref="v2")

    p1 = v1_registry.get_prompt(PROMPT_COACH)
    p2 = v2_registry.get_prompt(PROMPT_COACH)

    assert p1.version == "v1"
    assert p1.source == "local"
    assert p1.fallback_used is False
    assert p2.version == "v2"
    assert p1.system_prompt != p2.system_prompt

    # Rollback by requesting v1 explicitly
    rolled_back = v2_registry.get_prompt(PROMPT_COACH, ref_override="v1")
    assert rolled_back.version == "v1"
    assert rolled_back.system_prompt == p1.system_prompt


def test_remote_caching_and_refresh() -> None:
    remote = _FakeRemoteClient(template="Remote coach prompt v-prod")
    registry = PromptRegistry(
        source="remote",
        default_ref="prod",
        cache_ttl_seconds=300,
        remote_client=remote,
    )

    first = registry.get_prompt(PROMPT_COACH)
    second = registry.get_prompt(PROMPT_COACH)

    assert first.source == "remote"
    assert first.version == "prod"
    assert first.system_prompt == "Remote coach prompt v-prod"
    assert second == first
    assert remote.calls == 1

    cleared = registry.clear_cache()
    assert cleared == 1
    registry.get_prompt(PROMPT_COACH)
    assert remote.calls == 2


def test_remote_failure_falls_back_to_local() -> None:
    failing_remote = _FakeRemoteClient(should_fail=True)
    registry = PromptRegistry(
        source="remote",
        default_ref="v1",
        remote_client=failing_remote,
    )

    resolved = registry.get_prompt(PROMPT_COACH)

    assert resolved.source == "local"
    assert resolved.version == "v1"
    assert resolved.fallback_used is True
    assert resolved.error is not None
    assert "Remote hub unreachable" in resolved.error


def test_prompt_endpoints_and_stream_metadata(monkeypatch) -> None:
    monkeypatch.setattr(settings, "internal_api_key", "test-internal-key")
    registry = PromptRegistry(source="local", default_ref="v2")
    client = TestClient(create_app(llm_provider=MockLLMProvider(), prompt_registry=registry))

    unauth = client.get("/v1/prompts")
    assert unauth.status_code == 401

    res = client.get("/v1/prompts", headers={"X-Internal-Key": "test-internal-key"})
    assert res.status_code == 200
    body = res.json()
    assert body["source"] == "local"
    assert body["defaultRef"] == "v2"
    assert len(body["prompts"]) == 5
    assert body["prompts"][0]["version"] == "v2"
    assert "v1" in body["prompts"][0]["availableLocalVersions"]

    refresh = client.post("/v1/prompts/refresh", headers={"X-Internal-Key": "test-internal-key"})
    assert refresh.status_code == 200
    assert refresh.json()["status"] == "ok"

    with client.stream(
        "POST",
        "/v1/chat/stream",
        headers={"X-Internal-Key": "test-internal-key"},
        json={"messages": [{"role": "user", "content": "Explain caching"}]},
    ) as stream_res:
        assert stream_res.status_code == 200
        text = "".join(stream_res.iter_text())

    assert '"promptKey": "roundready-coach"' in text
    assert '"promptVersion": "v2"' in text
    assert '"promptSource": "local"' in text

    q_res = client.post(
        "/v1/interview/questions",
        headers={"X-Internal-Key": "test-internal-key"},
        json={"topic": "Caching", "role": "Backend Engineer", "count": 2},
    )
    assert q_res.status_code == 200
    assert q_res.json()["meta"]["promptVersion"] == "v2"
