from collections.abc import AsyncIterator
from typing import Protocol, TypeVar

from pydantic import BaseModel

from app.schemas import ChatMessage

T = TypeVar("T", bound=BaseModel)


class LLMProviderError(RuntimeError):
    """Raised when an LLM provider fails to complete a request."""


class LLMQuotaError(LLMProviderError):
    """Raised when the provider rejects a request due to rate/quota limits (HTTP 429)."""


class LLMProvider(Protocol):
    model_name: str

    def stream_chat(
        self,
        messages: list[ChatMessage],
        system_prompt: str,
        temperature: float,
        max_output_tokens: int,
    ) -> AsyncIterator[str]: ...

    async def generate_structured(
        self,
        prompt: str,
        system_prompt: str,
        response_model: type[T],
        temperature: float,
    ) -> T: ...

    async def count_tokens(self, text: str) -> tuple[int, bool]:
        """Returns (token_count, is_estimated)."""
        ...
