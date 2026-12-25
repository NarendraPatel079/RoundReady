import asyncio
import logging
from collections.abc import AsyncIterator
from typing import TypeVar

from google import genai
from google.genai import errors as genai_errors
from google.genai import types
from pydantic import BaseModel, ValidationError

from app.llm.base import LLMProviderError, LLMQuotaError
from app.schemas import ChatMessage

logger = logging.getLogger(__name__)
T = TypeVar("T", bound=BaseModel)


def _estimate_tokens(text: str) -> int:
    # Rough rule of thumb (~4 chars/token) used only as a fallback if count_tokens fails.
    return max(1, (len(text) + 3) // 4) if text else 0


def _map_gemini_error(exc: Exception) -> LLMProviderError:
    if isinstance(exc, genai_errors.APIError) and exc.code == 429:
        logger.warning("Gemini API quota error (HTTP 429): %s", exc.message)
        return LLMQuotaError(
            "Gemini free-tier rate limit reached. Wait a minute and try again."
        )
    if isinstance(exc, genai_errors.APIError):
        detail = (exc.message or "").strip()
        logger.error("Gemini API error (HTTP %s): %s", exc.code, detail)
        suffix = f": {detail}" if detail else "."
        return LLMProviderError(f"Gemini API error (HTTP {exc.code}){suffix}")
    logger.exception("Unexpected LLM provider error")
    return LLMProviderError(f"Unexpected LLM provider error ({type(exc).__name__}).")


class GeminiProvider:
    def __init__(self, api_key: str, model_name: str) -> None:
        if not api_key:
            raise ValueError("GEMINI_API_KEY is required when LLM_PROVIDER=gemini")
        self.model_name = model_name
        self._client = genai.Client(api_key=api_key)

    def _to_contents(self, messages: list[ChatMessage]) -> list[types.Content]:
        return [
            types.Content(
                role="model" if msg.role == "assistant" else "user",
                parts=[types.Part.from_text(text=msg.content)],
            )
            for msg in messages
        ]

    async def stream_chat(
        self,
        messages: list[ChatMessage],
        system_prompt: str,
        temperature: float,
        max_output_tokens: int,
    ) -> AsyncIterator[str]:
        config = types.GenerateContentConfig(
            system_instruction=system_prompt,
            temperature=temperature,
            max_output_tokens=max_output_tokens,
        )
        contents = self._to_contents(messages)
        queue: asyncio.Queue[str | Exception | None] = asyncio.Queue()
        loop = asyncio.get_running_loop()

        def _produce() -> None:
            # Run blocking SDK stream in a worker thread so FastAPI's event loop stays responsive.
            try:
                stream = self._client.models.generate_content_stream(
                    model=self.model_name,
                    contents=contents,
                    config=config,
                )
                for chunk in stream:
                    text = getattr(chunk, "text", None)
                    if text:
                        loop.call_soon_threadsafe(queue.put_nowait, text)
            except Exception as exc:  # pragma: no cover - mapped cleanly for API callers
                loop.call_soon_threadsafe(queue.put_nowait, _map_gemini_error(exc))
            finally:
                loop.call_soon_threadsafe(queue.put_nowait, None)

        producer = asyncio.create_task(asyncio.to_thread(_produce))
        try:
            while True:
                item = await queue.get()
                if item is None:
                    break
                if isinstance(item, Exception):
                    raise item
                yield item
        finally:
            if not producer.done():
                producer.cancel()

    async def generate_structured(
        self,
        prompt: str,
        system_prompt: str,
        response_model: type[T],
        temperature: float,
    ) -> T:
        config = types.GenerateContentConfig(
            system_instruction=system_prompt,
            temperature=temperature,
            response_mime_type="application/json",
            response_schema=response_model,
        )

        try:
            response = await asyncio.to_thread(
                self._client.models.generate_content,
                model=self.model_name,
                contents=prompt,
                config=config,
            )
        except Exception as exc:
            raise _map_gemini_error(exc) from exc

        text = getattr(response, "text", None)
        if not text:
            raise LLMProviderError("Gemini returned an empty structured response.")
        try:
            return response_model.model_validate_json(text)
        except ValidationError as exc:
            logger.error("Gemini structured output failed validation: %s", exc)
            raise LLMProviderError("Gemini returned JSON that did not match the expected schema.") from exc

    async def count_tokens(self, text: str) -> tuple[int, bool]:
        if not text:
            return 0, False
        try:
            result = await asyncio.to_thread(
                self._client.models.count_tokens,
                model=self.model_name,
                contents=text,
            )
            total = getattr(result, "total_tokens", None)
            if isinstance(total, int):
                return total, False
        except Exception:
            pass
        return _estimate_tokens(text), True
