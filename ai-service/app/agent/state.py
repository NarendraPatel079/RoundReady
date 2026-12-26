from __future__ import annotations

from typing import Any, Literal, TypedDict


class RevisionAgentState(TypedDict, total=False):
    user_id: str
    thread_id: str
    weak_topics: list[str]
    hours_per_week: float
    weeks: int
    draft_plan: dict[str, Any] | None
    attempts: int
    max_retries: int
    step_count: int
    max_steps: int
    last_error: str | None
    approval_decision: Literal["approve", "reject"] | None
    approval_feedback: str | None
    final_status: Literal["awaiting_approval", "approved", "rejected", "failed"]
    summary: str
    node_trace: list[str]
