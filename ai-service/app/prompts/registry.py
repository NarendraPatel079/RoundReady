from __future__ import annotations

import json
import logging
import time
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Any, Literal

logger = logging.getLogger(__name__)

PROMPT_COACH = "roundready-coach"
PROMPT_RAG_COACH = "roundready-rag-coach"
PROMPT_TOOLS_COACH = "roundready-tools-coach"
PROMPT_GENERATE_QUESTIONS = "roundready-generate-questions"
PROMPT_SCORE_ANSWER = "roundready-score-answer"
PROMPT_KEYS = (
    PROMPT_COACH,
    PROMPT_RAG_COACH,
    PROMPT_TOOLS_COACH,
    PROMPT_GENERATE_QUESTIONS,
    PROMPT_SCORE_ANSWER,
)

DEFAULT_LOCAL_PROMPTS_PATH = Path(__file__).resolve().parent / "local_prompts.json"

PromptSource = Literal["remote", "local"]


@dataclass(frozen=True)
class ResolvedPrompt:
    key: str
    version: str
    source: PromptSource
    system_prompt: str
    fallback_used: bool = False
    error: str | None = None

    def to_meta(self) -> dict[str, Any]:
        return {
            "promptKey": self.key,
            "promptVersion": self.version,
            "promptSource": self.source,
            "fallbackUsed": self.fallback_used,
        }


@dataclass
class _CacheEntry:
    resolved: ResolvedPrompt
    expires_at: float


def _extract_system_prompt(pulled_object: Any) -> str:
    """Extracts the system prompt text from a LangChain ChatPromptTemplate or plain prompt."""
    if isinstance(pulled_object, str):
        return pulled_object.strip()

    # Standard ChatPromptTemplate pulled from LangSmith Prompt Hub
    messages = getattr(pulled_object, "messages", None)
    if messages:
        for msg in messages:
            msg_type = getattr(msg, "type", None)
            class_name = type(msg).__name__.lower()
            if msg_type == "system" or "system" in class_name:
                prompt_inner = getattr(msg, "prompt", None)
                template = getattr(prompt_inner, "template", None)
                if isinstance(template, str) and template.strip():
                    return template.strip()
                content = getattr(msg, "content", None)
                if isinstance(content, str) and content.strip():
                    return content.strip()

    # Fallback for PromptTemplate-like objects
    template = getattr(pulled_object, "template", None)
    if isinstance(template, str) and template.strip():
        return template.strip()

    raise ValueError("Pulled remote prompt did not contain a readable system prompt.")


class PromptRegistry:
    """Versioned prompt loader with TTL cache, remote hub lookup, and local fallback."""

    def __init__(
        self,
        *,
        source: str = "local",
        default_ref: str = "v1",
        cache_ttl_seconds: int = 300,
        local_path: Path = DEFAULT_LOCAL_PROMPTS_PATH,
        remote_client: Any | None = None,
        api_key: str = "",
        endpoint: str = "https://aws.api.smith.langchain.com",
        prompt_owner: str = "",
    ) -> None:
        normalized_source = source.strip().lower()
        if normalized_source not in {"local", "remote"}:
            logger.warning(
                "Unknown PROMPT_REGISTRY_SOURCE=%r; defaulting to 'local'.", source
            )
            normalized_source = "local"

        self.source: PromptSource = normalized_source  # type: ignore[assignment]
        self.default_ref = default_ref.strip() or "v1"
        self.cache_ttl_seconds = max(0, int(cache_ttl_seconds))
        self._local_catalog = json.loads(local_path.read_text(encoding="utf-8"))
        self._remote_client = remote_client
        self._api_key = api_key
        self._endpoint = endpoint
        self._prompt_owner = prompt_owner.strip().strip("/")
        self._cache: dict[tuple[str, str], _CacheEntry] = {}

    def available_local_versions(self, key: str) -> list[str]:
        entry = self._local_catalog.get(key, {})
        versions = entry.get("versions", {})
        return sorted(versions.keys())

    def _get_local_prompt(
        self, key: str, ref: str, *, fallback_used: bool = False, error: str | None = None
    ) -> ResolvedPrompt:
        entry = self._local_catalog.get(key)
        if not entry:
            raise KeyError(f"Unknown prompt key: {key}")

        versions: dict[str, str] = entry.get("versions", {})
        if ref in versions:
            chosen_version = ref
        elif "v1" in versions:
            chosen_version = "v1"
        else:
            chosen_version = sorted(versions.keys())[0]

        return ResolvedPrompt(
            key=key,
            version=chosen_version,
            source="local",
            system_prompt=versions[chosen_version],
            fallback_used=fallback_used,
            error=error,
        )

    def _ensure_remote_client(self) -> Any:
        if self._remote_client is not None:
            return self._remote_client
        if not self._api_key:
            raise RuntimeError("LANGSMITH_API_KEY is not configured for remote prompt registry.")
        from langsmith import Client

        self._remote_client = Client(api_key=self._api_key, api_url=self._endpoint)
        return self._remote_client

    def _fetch_remote(self, key: str, ref: str) -> ResolvedPrompt:
        client = self._ensure_remote_client()
        qualified = f"{self._prompt_owner}/{key}" if self._prompt_owner else key
        identifier = f"{qualified}:{ref}" if ref and ref != "latest" else qualified
        pulled = client.pull_prompt(identifier)
        system_prompt = _extract_system_prompt(pulled)
        return ResolvedPrompt(
            key=key,
            version=ref,
            source="remote",
            system_prompt=system_prompt,
            fallback_used=False,
        )

    def get_prompt(self, key: str, ref_override: str | None = None) -> ResolvedPrompt:
        ref = (ref_override or self.default_ref).strip() or "v1"
        cache_key = (key, ref)
        now = time.monotonic()

        cached = self._cache.get(cache_key)
        if cached and now < cached.expires_at:
            return cached.resolved

        if self.source == "remote":
            try:
                resolved = self._fetch_remote(key, ref)
            except Exception as exc:
                reason = f"{type(exc).__name__}: {exc}"
                logger.warning(
                    "Remote prompt %s:%s unavailable (%s); falling back to local.",
                    key,
                    ref,
                    reason,
                )
                resolved = self._get_local_prompt(
                    key, ref, fallback_used=True, error=reason
                )
        else:
            resolved = self._get_local_prompt(key, ref)

        if self.cache_ttl_seconds > 0:
            self._cache[cache_key] = _CacheEntry(
                resolved=resolved,
                expires_at=now + self.cache_ttl_seconds,
            )
        return resolved

    def clear_cache(self) -> int:
        cleared = len(self._cache)
        self._cache.clear()
        return cleared

    def list_active_prompts(self) -> list[dict[str, Any]]:
        items: list[dict[str, Any]] = []
        for key in PROMPT_KEYS:
            resolved = self.get_prompt(key)
            data = asdict(resolved)
            data.pop("system_prompt", None)
            data["availableLocalVersions"] = self.available_local_versions(key)
            items.append(data)
        return items
