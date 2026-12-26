from typing import Literal

from pydantic import BaseModel, Field


class ChatMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=16000)


class RetrievedChunk(BaseModel):
    file_name: str = Field(min_length=1, max_length=255)
    section: str = Field(min_length=1, max_length=200)
    text: str = Field(min_length=1, max_length=6000)
    score: float = Field(ge=-1.0, le=1.0)


class ChatStreamRequest(BaseModel):
    messages: list[ChatMessage] = Field(min_length=1, max_length=40)
    temperature: float | None = Field(default=None, ge=0.0, le=1.5)
    max_output_tokens: int | None = Field(default=None, ge=64, le=4096)
    rag_enabled: bool = False
    context_chunks: list[RetrievedChunk] = Field(default_factory=list, max_length=12)
    rag_low_confidence: bool = False


class GenerateQuestionsRequest(BaseModel):
    topic: str = Field(min_length=2, max_length=200)
    role: str = Field(default="Full-Stack Software Engineer", min_length=2, max_length=120)
    count: int = Field(default=3, ge=1, le=5)
    difficulty: Literal["junior", "mid", "senior"] = "mid"
    temperature: float = Field(default=0.2, ge=0.0, le=1.5)


class InterviewQuestion(BaseModel):
    id: int = Field(description="1-based question number.")
    question: str = Field(description="Clear, focused interview question.")
    focus_area: str = Field(description="Core skill or concept being tested.")
    difficulty: Literal["junior", "mid", "senior"] = Field(
        description="Difficulty level of this question."
    )
    hint: str = Field(description="Short hint without giving away the full answer.")


class InterviewQuestionSet(BaseModel):
    topic: str
    role: str
    questions: list[InterviewQuestion]


class ScoreAnswerRequest(BaseModel):
    question: str = Field(min_length=5, max_length=2000)
    answer: str = Field(min_length=2, max_length=8000)
    topic: str = Field(default="General", min_length=2, max_length=200)
    temperature: float = Field(default=0.2, ge=0.0, le=1.5)


class AnswerEvaluation(BaseModel):
    score: int = Field(ge=1, le=10, description="Score from 1 (weak) to 10 (strong).")
    verdict: str = Field(description="One-line summary verdict.")
    strengths: list[str] = Field(description="Specific things the candidate got right.")
    gaps: list[str] = Field(description="Missing concepts, inaccuracies, or unclear areas.")
    model_answer: str = Field(description="Concise high-scoring example answer.")
    follow_up_question: str = Field(
        description="One realistic follow-up question an interviewer would ask next."
    )


class TokenCountRequest(BaseModel):
    text: str = Field(min_length=0, max_length=32000)


class TokenCountResponse(BaseModel):
    tokens: int
    model: str
    estimated: bool = False


class EmbedQueryRequest(BaseModel):
    text: str = Field(min_length=1, max_length=8000)


class EmbedQueryResponse(BaseModel):
    embedding: list[float]
    model: str
    dimensions: int


class InvokeToolRequest(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    args: dict[str, object] = Field(default_factory=dict)


class ToolChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=8000)
    temperature: float = Field(default=0.2, ge=0.0, le=1.5)
    max_steps: int | None = Field(default=None, ge=1, le=5)


class StartAgentPlanRequest(BaseModel):
    user_id: str = Field(min_length=1, max_length=120)
    weak_topics: list[str] = Field(min_length=1, max_length=10)
    hours_per_week: float = Field(ge=0.5, le=40.0)
    weeks: int = Field(default=2, ge=1, le=12)


class ResumeAgentPlanRequest(BaseModel):
    thread_id: str = Field(min_length=1, max_length=120)
    decision: Literal["approve", "reject"]
    feedback: str | None = Field(default=None, max_length=500)
