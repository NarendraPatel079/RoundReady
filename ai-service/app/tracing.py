from __future__ import annotations

import logging
import os
from collections.abc import Callable
from typing import Any, TypeVar

from app.config import settings

logger = logging.getLogger(__name__)
F = TypeVar("F", bound=Callable[..., Any])


def configure_tracing() -> bool:
    """Enables LangSmith tracing when explicitly turned on and an API key is present."""
    if not settings.langsmith_tracing or not settings.langsmith_api_key:
        os.environ["LANGSMITH_TRACING"] = "false"
        return False

    os.environ["LANGSMITH_TRACING"] = "true"
    os.environ["LANGSMITH_API_KEY"] = settings.langsmith_api_key
    os.environ["LANGSMITH_PROJECT"] = settings.langsmith_project
    os.environ["LANGSMITH_ENDPOINT"] = settings.langsmith_endpoint
    logger.info("LangSmith tracing enabled for project=%s", settings.langsmith_project)
    return True


def is_tracing_enabled() -> bool:
    return bool(settings.langsmith_tracing and settings.langsmith_api_key)


def trace_run(name: str, run_type: str = "chain") -> Callable[[F], F]:
    """Wraps a function with LangSmith @traceable when available; safe no-op otherwise."""
    try:
        from langsmith import traceable

        return traceable(name=name, run_type=run_type)  # type: ignore[return-value]
    except Exception:
        def _passthrough(fn: F) -> F:
            return fn
        return _passthrough


def attach_trace_metadata(metadata: dict[str, Any]) -> None:
    """Adds prompt/model metadata to the active LangSmith run if tracing is active."""
    if not is_tracing_enabled():
        return
    try:
        from langsmith.run_helpers import get_current_run_tree

        run = get_current_run_tree()
        if run is not None:
            run.add_metadata(metadata)
    except Exception:
        # Tracing must never break user-facing responses.
        pass
