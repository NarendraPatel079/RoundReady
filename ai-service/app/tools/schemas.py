from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field


class StudyScheduleInput(BaseModel):
    weak_topics: list[str] = Field(
        ...,
        min_length=1,
        max_length=10,
        description="List of interview topics the candidate wants to revise (1 to 10 items).",
    )
    hours_per_week: float = Field(
        ...,
        ge=0.5,
        le=40.0,
        description="Available study hours per week (must be between 0.5 and 40).",
    )
    weeks: int = Field(
        default=2,
        ge=1,
        le=12,
        description="Total revision duration in weeks (1 to 12).",
    )


class ReadinessScoreInput(BaseModel):
    scores: list[int] = Field(
        ...,
        min_length=1,
        max_length=50,
        description="List of mock interview scores from 1 to 10.",
    )
    target_score: int = Field(
        default=8,
        ge=1,
        le=10,
        description="Desired interview readiness score threshold (1 to 10).",
    )


class TokenBudgetInput(BaseModel):
    text: str = Field(
        ...,
        min_length=1,
        max_length=32000,
        description="Text snippet to estimate token count for.",
    )
    context_budget: int = Field(
        default=8192,
        ge=128,
        le=1_000_000,
        description="Target context window token budget to compare against.",
    )


class InterviewChecklistInput(BaseModel):
    role: str = Field(
        ...,
        min_length=2,
        max_length=120,
        description="Target engineering role (e.g. 'Senior React Engineer').",
    )
    topic: str = Field(
        ...,
        min_length=2,
        max_length=120,
        description="Interview topic to prepare (e.g. 'RAG Architecture', 'Express 5').",
    )
    difficulty: Literal["junior", "mid", "senior"] = Field(
        default="mid",
        description="Seniority calibration level: 'junior', 'mid', or 'senior'.",
    )
