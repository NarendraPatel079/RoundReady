import asyncio
from collections.abc import AsyncIterator
from typing import TypeVar

from pydantic import BaseModel

from app.schemas import (
    AnswerEvaluation,
    ChatMessage,
    InterviewQuestion,
    InterviewQuestionSet,
)

T = TypeVar("T", bound=BaseModel)


class MockLLMProvider:
    """Deterministic provider for offline unit tests and local mock demos."""

    def __init__(self, model_name: str = "mock-model") -> None:
        self.model_name = model_name

    async def stream_chat(
        self,
        messages: list[ChatMessage],
        system_prompt: str,
        temperature: float,
        max_output_tokens: int,
    ) -> AsyncIterator[str]:
        last_user = next(
            (m.content for m in reversed(messages) if m.role == "user"),
            "hello",
        )
        reply = (
            f"Mock coach reply (temp={temperature}, history={len(messages)}): "
            f"You asked about **{last_user[:80]}**. Try explaining the core trade-off first."
        )
        for token in reply.split(" "):
            yield token + " "
            await asyncio.sleep(0)

    async def generate_structured(
        self,
        prompt: str,
        system_prompt: str,
        response_model: type[T],
        temperature: float,
    ) -> T:
        if response_model is InterviewQuestionSet:
            payload = InterviewQuestionSet(
                topic="Mock Topic",
                role="Full-Stack Software Engineer",
                questions=[
                    InterviewQuestion(
                        id=1,
                        question="How would you prevent race conditions in async React data fetching?",
                        focus_area="React concurrency & cleanup",
                        difficulty="mid",
                        hint="Think about AbortController and effect cleanup functions.",
                    ),
                    InterviewQuestion(
                        id=2,
                        question="Explain how Express 5 handles rejected promises differently than Express 4.",
                        focus_area="Node.js & Express 5",
                        difficulty="mid",
                        hint="Consider error-handling middleware forwarding.",
                    ),
                ],
            )
            return response_model.model_validate(payload.model_dump())

        if response_model is AnswerEvaluation:
            payload = AnswerEvaluation(
                score=7,
                verdict="Solid core understanding with room to sharpen edge cases.",
                strengths=["Identified the main mechanism accurately."],
                gaps=["Did not cover cancellation or error fallback trade-offs."],
                model_answer=(
                    "Use AbortController inside useEffect cleanup so stale responses never overwrite newer state."
                ),
                follow_up_question="What happens if the request aborts after headers arrive?",
            )
            return response_model.model_validate(payload.model_dump())

        raise ValueError(f"Unsupported mock schema: {response_model.__name__}")

    async def count_tokens(self, text: str) -> tuple[int, bool]:
        count = max(1, (len(text) + 3) // 4) if text else 0
        return count, True
