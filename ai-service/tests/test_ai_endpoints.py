import json

from fastapi.testclient import TestClient

from app.config import settings
from app.llm.mock import MockLLMProvider
from app.main import create_app


def _client_with_key(monkeypatch, key: str = "test-internal-key") -> TestClient:
    monkeypatch.setattr(settings, "internal_api_key", key)
    return TestClient(create_app(llm_provider=MockLLMProvider()))


def test_v1_rejects_missing_or_wrong_internal_key(monkeypatch) -> None:
    client = _client_with_key(monkeypatch, "secret-key")

    missing = client.post("/v1/tokens/count", json={"text": "hello"})
    wrong = client.post(
        "/v1/tokens/count",
        json={"text": "hello"},
        headers={"X-Internal-Key": "nope"},
    )

    assert missing.status_code == 401
    assert wrong.status_code == 401


def test_stream_chat_emits_sse_events(monkeypatch) -> None:
    client = _client_with_key(monkeypatch)

    with client.stream(
        "POST",
        "/v1/chat/stream",
        headers={"X-Internal-Key": "test-internal-key"},
        json={
            "messages": [{"role": "user", "content": "Explain closures in JS"}],
            "temperature": 0.5,
        },
    ) as response:
        assert response.status_code == 200
        assert "text/event-stream" in response.headers["content-type"]
        body = "".join(response.iter_text())

    assert "event: delta" in body
    assert "event: meta" in body
    assert "event: done" in body
    assert "closures" in body


def test_generate_questions_returns_structured_schema(monkeypatch) -> None:
    client = _client_with_key(monkeypatch)

    response = client.post(
        "/v1/interview/questions",
        headers={"X-Internal-Key": "test-internal-key"},
        json={"topic": "React Hooks", "role": "Frontend Engineer", "count": 2},
    )

    assert response.status_code == 200
    data = response.json()
    assert len(data["questions"]) == 2
    assert set(data["questions"][0].keys()) == {
        "id",
        "question",
        "focus_area",
        "difficulty",
        "hint",
    }


def test_score_answer_returns_structured_evaluation(monkeypatch) -> None:
    client = _client_with_key(monkeypatch)

    response = client.post(
        "/v1/interview/score",
        headers={"X-Internal-Key": "test-internal-key"},
        json={
            "topic": "React",
            "question": "How do you cancel fetches in useEffect?",
            "answer": "Use AbortController and abort in cleanup.",
        },
    )

    assert response.status_code == 200
    data = response.json()
    assert 1 <= data["score"] <= 10
    assert isinstance(data["strengths"], list)
    assert isinstance(data["gaps"], list)
    assert data["follow_up_question"]


def test_count_tokens_returns_count(monkeypatch) -> None:
    client = _client_with_key(monkeypatch)

    response = client.post(
        "/v1/tokens/count",
        headers={"X-Internal-Key": "test-internal-key"},
        json={"text": json.dumps({"hello": "world"})},
    )

    assert response.status_code == 200
    assert response.json()["tokens"] > 0
