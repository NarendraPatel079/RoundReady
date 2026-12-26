from functools import lru_cache

from app.config import settings
from app.tools.coaching_tools import (
    COACHING_TOOLS,
    TOOL_MAP,
    execute_tool_safely,
    list_tool_specs,
)
from app.tools.runner import LangChainToolRunner, MockToolRunner, ToolCallingRunner


@lru_cache(maxsize=1)
def get_tool_runner() -> ToolCallingRunner:
    if settings.llm_provider.strip().lower() == "mock":
        return MockToolRunner()
    return LangChainToolRunner(
        api_key=settings.gemini_api_key,
        model_name=settings.gemini_model,
    )


__all__ = [
    "COACHING_TOOLS",
    "TOOL_MAP",
    "ToolCallingRunner",
    "execute_tool_safely",
    "get_tool_runner",
    "list_tool_specs",
]
