from functools import lru_cache

from app.config import settings
from app.prompts.registry import (
    PROMPT_COACH,
    PROMPT_GENERATE_QUESTIONS,
    PROMPT_KEYS,
    PROMPT_RAG_COACH,
    PROMPT_SCORE_ANSWER,
    PROMPT_TOOLS_COACH,
    PromptRegistry,
    ResolvedPrompt,
)


@lru_cache(maxsize=1)
def get_prompt_registry() -> PromptRegistry:
    return PromptRegistry(
        source=settings.prompt_registry_source,
        default_ref=settings.prompt_version_ref,
        cache_ttl_seconds=settings.prompt_cache_ttl_seconds,
        api_key=settings.langsmith_api_key,
        endpoint=settings.langsmith_endpoint,
        prompt_owner=settings.langsmith_prompt_owner,
    )


__all__ = [
    "PROMPT_COACH",
    "PROMPT_GENERATE_QUESTIONS",
    "PROMPT_KEYS",
    "PROMPT_RAG_COACH",
    "PROMPT_SCORE_ANSWER",
    "PROMPT_TOOLS_COACH",
    "PromptRegistry",
    "ResolvedPrompt",
    "get_prompt_registry",
]
