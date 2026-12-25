import json
import secrets
from collections.abc import AsyncIterator

from fastapi import Depends, FastAPI, Header, HTTPException
from fastapi.responses import StreamingResponse

from app.config import settings
from app.llm.base import LLMProvider, LLMProviderError, LLMQuotaError
from app.llm.factory import get_llm_provider
from app.prompts import (
    COACH_SYSTEM_PROMPT,
    GENERATE_QUESTIONS_SYSTEM_PROMPT,
    SCORE_ANSWER_SYSTEM_PROMPT,
)
from app.schemas import (
    AnswerEvaluation,
    ChatStreamRequest,
    GenerateQuestionsRequest,
    InterviewQuestionSet,
    ScoreAnswerRequest,
    TokenCountRequest,
    TokenCountResponse,
)


def _format_sse(event: str, payload: dict[str, object]) -> str:
    return f"event: {event}\ndata: {json.dumps(payload)}\n\n"


def require_internal_key(
    x_internal_key: str | None = Header(default=None, alias="X-Internal-Key"),
) -> None:
    if not settings.internal_api_key:
        raise HTTPException(
            status_code=503,
            detail="INTERNAL_API_KEY is not configured on ai-service.",
        )
    if not x_internal_key or not secrets.compare_digest(
        x_internal_key, settings.internal_api_key
    ):
        raise HTTPException(status_code=401, detail="Invalid internal API key.")


def create_app(llm_provider: LLMProvider | None = None) -> FastAPI:
    app = FastAPI(title=f"{settings.app_name} AI Service", version=settings.app_version)

    def _provider() -> LLMProvider:
        return llm_provider if llm_provider is not None else get_llm_provider()

    @app.get("/health")
    async def health() -> dict[str, str]:
        return {
            "status": "ok",
            "service": "ai-service",
            "appName": settings.app_name,
            "version": settings.app_version,
            "environment": settings.environment,
        }

    @app.post("/v1/chat/stream", dependencies=[Depends(require_internal_key)])
    async def chat_stream(
        request: ChatStreamRequest,
        provider: LLMProvider = Depends(_provider),
    ) -> StreamingResponse:
        temperature = (
            request.temperature
            if request.temperature is not None
            else settings.default_temperature
        )
        max_output_tokens = (
            request.max_output_tokens
            if request.max_output_tokens is not None
            else settings.default_max_output_tokens
        )
        joined_input = "\n".join(f"{m.role}: {m.content}" for m in request.messages)

        async def event_generator() -> AsyncIterator[str]:
            input_tokens, _ = await provider.count_tokens(
                COACH_SYSTEM_PROMPT + "\n" + joined_input
            )
            output_parts: list[str] = []

            try:
                async for delta in provider.stream_chat(
                    messages=request.messages,
                    system_prompt=COACH_SYSTEM_PROMPT,
                    temperature=temperature,
                    max_output_tokens=max_output_tokens,
                ):
                    output_parts.append(delta)
                    yield _format_sse("delta", {"text": delta})

                output_tokens, estimated = await provider.count_tokens(
                    "".join(output_parts)
                )
                yield _format_sse(
                    "meta",
                    {
                        "model": provider.model_name,
                        "temperature": temperature,
                        "inputTokens": input_tokens,
                        "outputTokens": output_tokens,
                        "estimated": estimated,
                    },
                )
                yield _format_sse("done", {"status": "complete"})
            except LLMQuotaError as exc:
                yield _format_sse("error", {"code": "quota_exceeded", "message": str(exc)})
            except LLMProviderError as exc:
                yield _format_sse("error", {"code": "provider_error", "message": str(exc)})
            except Exception:
                yield _format_sse(
                    "error",
                    {"code": "internal_error", "message": "Failed to generate reply."},
                )

        return StreamingResponse(
            event_generator(),
            media_type="text/event-stream",
            headers={
                "Cache-Control": "no-cache",
                "X-Accel-Buffering": "no",
            },
        )

    @app.post(
        "/v1/interview/questions",
        response_model=InterviewQuestionSet,
        dependencies=[Depends(require_internal_key)],
    )
    async def generate_questions(
        request: GenerateQuestionsRequest,
        provider: LLMProvider = Depends(_provider),
    ) -> InterviewQuestionSet:
        prompt = (
            f"Role: {request.role}\n"
            f"Topic: {request.topic}\n"
            f"Difficulty: {request.difficulty}\n"
            f"Number of questions: {request.count}\n"
            "Generate the interview question set now."
        )
        try:
            result = await provider.generate_structured(
                prompt=prompt,
                system_prompt=GENERATE_QUESTIONS_SYSTEM_PROMPT,
                response_model=InterviewQuestionSet,
                temperature=request.temperature,
            )
            return result
        except LLMQuotaError as exc:
            raise HTTPException(status_code=429, detail=str(exc)) from exc
        except LLMProviderError as exc:
            raise HTTPException(status_code=502, detail=str(exc)) from exc

    @app.post(
        "/v1/interview/score",
        response_model=AnswerEvaluation,
        dependencies=[Depends(require_internal_key)],
    )
    async def score_answer(
        request: ScoreAnswerRequest,
        provider: LLMProvider = Depends(_provider),
    ) -> AnswerEvaluation:
        prompt = (
            f"Topic: {request.topic}\n"
            f"Interview question: {request.question}\n"
            f"Candidate answer: {request.answer}\n"
            "Evaluate the candidate's answer strictly and fairly."
        )
        try:
            return await provider.generate_structured(
                prompt=prompt,
                system_prompt=SCORE_ANSWER_SYSTEM_PROMPT,
                response_model=AnswerEvaluation,
                temperature=request.temperature,
            )
        except LLMQuotaError as exc:
            raise HTTPException(status_code=429, detail=str(exc)) from exc
        except LLMProviderError as exc:
            raise HTTPException(status_code=502, detail=str(exc)) from exc

    @app.post(
        "/v1/tokens/count",
        response_model=TokenCountResponse,
        dependencies=[Depends(require_internal_key)],
    )
    async def count_tokens(
        request: TokenCountRequest,
        provider: LLMProvider = Depends(_provider),
    ) -> TokenCountResponse:
        tokens, estimated = await provider.count_tokens(request.text)
        return TokenCountResponse(
            tokens=tokens,
            model=provider.model_name,
            estimated=estimated,
        )

    return app


app = create_app()
