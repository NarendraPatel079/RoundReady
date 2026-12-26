import pytest

from app.config import settings


@pytest.fixture(autouse=True)
def _disable_langsmith_during_tests(monkeypatch: pytest.MonkeyPatch) -> None:
    """Prevent pytest runs from burning free-tier LangSmith traces or hitting remote hubs."""
    monkeypatch.setattr(settings, "langsmith_tracing", False)
    monkeypatch.setenv("LANGSMITH_TRACING", "false")
    monkeypatch.setenv("PROMPT_REGISTRY_SOURCE", "local")
