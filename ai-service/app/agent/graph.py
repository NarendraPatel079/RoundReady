from __future__ import annotations

import logging
import uuid
from collections.abc import Callable
from typing import Any, Literal

from langgraph.checkpoint.memory import MemorySaver
from langgraph.graph import END, START, StateGraph
from langgraph.types import Command, interrupt

from app.agent.state import RevisionAgentState
from app.tools.coaching_tools import execute_tool_safely
from app.tracing import trace_run

logger = logging.getLogger(__name__)

ToolExecutor = Callable[[str, dict[str, Any]], dict[str, Any]]

_DEFAULT_CHECKPOINTER = MemorySaver()


def _dedupe_topics(topics: list[str]) -> list[str]:
    seen: set[str] = set()
    cleaned: list[str] = []
    for raw in topics:
        topic = raw.strip()
        lower = topic.lower()
        if topic and lower not in seen:
            seen.add(lower)
            cleaned.append(topic)
    return cleaned[:10]


def build_revision_graph(
    *,
    checkpointer: MemorySaver | None = None,
    tool_executor: ToolExecutor = execute_tool_safely,
):
    """Builds the stateful LangGraph revision planner with retries, step limits, and HITL."""

    def validate_and_analyze(state: RevisionAgentState) -> dict[str, Any]:
        trace = [*state.get("node_trace", []), "validate_and_analyze"]
        steps = state.get("step_count", 0) + 1
        topics = _dedupe_topics(state.get("weak_topics", []))

        if not topics:
            return {
                "weak_topics": [],
                "step_count": steps,
                "node_trace": trace,
                "last_error": "Provide at least one weak topic to plan revision.",
                "final_status": "failed",
                "summary": "Could not draft a study plan because no weak topics were provided.",
            }

        return {
            "weak_topics": topics,
            "attempts": state.get("attempts", 0),
            "step_count": steps,
            "last_error": None,
            "node_trace": trace,
        }

    def route_after_validate(state: RevisionAgentState) -> Literal["draft_plan", "__end__"]:
        if state.get("final_status") == "failed":
            return END
        return "draft_plan"

    def draft_plan(state: RevisionAgentState) -> dict[str, Any]:
        trace = [*state.get("node_trace", []), "draft_plan"]
        attempts = state.get("attempts", 0) + 1
        steps = state.get("step_count", 0) + 1

        outcome = tool_executor(
            "calculate_study_schedule",
            {
                "weak_topics": state.get("weak_topics", []),
                "hours_per_week": state.get("hours_per_week", 6.0),
                "weeks": state.get("weeks", 2),
            },
        )

        if not outcome.get("ok"):
            err_msg = str(outcome.get("error") or "Failed to generate study schedule.")
            logger.warning("Agent draft_plan attempt %d failed: %s", attempts, err_msg)
            max_retries = state.get("max_retries", 2)
            max_steps = state.get("max_steps", 8)
            exhausted = attempts > max_retries or steps >= max_steps
            return {
                "attempts": attempts,
                "step_count": steps,
                "draft_plan": None,
                "last_error": err_msg,
                "node_trace": trace,
                **(
                    {
                        "final_status": "failed",
                        "summary": f"Stopped after {attempts} attempt(s): {err_msg}",
                    }
                    if exhausted
                    else {}
                ),
            }

        return {
            "attempts": attempts,
            "step_count": steps,
            "draft_plan": outcome["result"],
            "last_error": None,
            "final_status": "awaiting_approval",
            "node_trace": trace,
        }

    def route_after_draft(
        state: RevisionAgentState,
    ) -> Literal["draft_plan", "human_approval", "__end__"]:
        if state.get("draft_plan"):
            return "human_approval"
        if state.get("final_status") == "failed":
            return END
        return "draft_plan"

    def human_approval(state: RevisionAgentState) -> dict[str, Any]:
        # IMPORTANT: This node must stay idempotent with zero DB writes because
        # LangGraph re-runs an interrupted node from the top upon resume.
        decision_payload = interrupt(
            {
                "threadId": state.get("thread_id"),
                "weakTopics": state.get("weak_topics", []),
                "hoursPerWeek": state.get("hours_per_week", 6.0),
                "weeks": state.get("weeks", 2),
                "proposedPlan": state.get("draft_plan"),
                "message": "Review and approve this study plan before saving.",
            }
        )

        decision: Literal["approve", "reject"] = "reject"
        feedback: str | None = None
        if isinstance(decision_payload, dict):
            raw_decision = str(decision_payload.get("decision", "reject")).lower()
            decision = "approve" if raw_decision == "approve" else "reject"
            raw_fb = decision_payload.get("feedback")
            feedback = str(raw_fb).strip() if raw_fb else None
        elif isinstance(decision_payload, str) and decision_payload.lower() == "approve":
            decision = "approve"

        return {
            "step_count": state.get("step_count", 0) + 1,
            "approval_decision": decision,
            "approval_feedback": feedback,
            "node_trace": [*state.get("node_trace", []), "human_approval"],
        }

    def finalize_plan(state: RevisionAgentState) -> dict[str, Any]:
        trace = [*state.get("node_trace", []), "finalize_plan"]
        steps = state.get("step_count", 0) + 1
        decision = state.get("approval_decision")
        feedback = state.get("approval_feedback")

        if decision == "approve":
            total_hours = (state.get("draft_plan") or {}).get("total_hours", 0)
            hours_label = f"{total_hours:g}" if isinstance(total_hours, (int, float)) else str(total_hours)
            topics = ", ".join(state.get("weak_topics", []))
            return {
                "step_count": steps,
                "node_trace": trace,
                "final_status": "approved",
                "summary": f"Approved and saved your {hours_label}-hour revision plan covering: {topics}.",
            }

        reason = f" Note: {feedback}" if feedback else ""
        return {
            "step_count": steps,
            "node_trace": trace,
            "final_status": "rejected",
            "summary": f"Plan rejected — your previous saved study plan was left unchanged.{reason}",
        }

    graph = StateGraph(RevisionAgentState)
    graph.add_node("validate_and_analyze", validate_and_analyze)
    graph.add_node("draft_plan", draft_plan)
    graph.add_node("human_approval", human_approval)
    graph.add_node("finalize_plan", finalize_plan)

    graph.add_edge(START, "validate_and_analyze")
    graph.add_conditional_edges("validate_and_analyze", route_after_validate)
    graph.add_conditional_edges("draft_plan", route_after_draft)
    graph.add_edge("human_approval", "finalize_plan")
    graph.add_edge("finalize_plan", END)

    return graph.compile(checkpointer=checkpointer or _DEFAULT_CHECKPOINTER)


_DEFAULT_GRAPH = build_revision_graph(checkpointer=_DEFAULT_CHECKPOINTER)


@trace_run(name="roundready.agent_start", run_type="chain")
def start_revision_agent(
    *,
    user_id: str,
    weak_topics: list[str],
    hours_per_week: float,
    weeks: int,
    max_retries: int = 2,
    max_steps: int = 8,
    compiled_graph: Any = None,
) -> dict[str, Any]:
    thread_id = str(uuid.uuid4())
    graph = compiled_graph or _DEFAULT_GRAPH
    config = {"configurable": {"thread_id": thread_id}}

    initial_state: RevisionAgentState = {
        "user_id": user_id,
        "thread_id": thread_id,
        "weak_topics": weak_topics,
        "hours_per_week": hours_per_week,
        "weeks": weeks,
        "draft_plan": None,
        "attempts": 0,
        "max_retries": max_retries,
        "step_count": 0,
        "max_steps": max_steps,
        "last_error": None,
        "approval_decision": None,
        "approval_feedback": None,
        "node_trace": [],
    }

    result = graph.invoke(initial_state, config)
    snapshot = graph.get_state(config)
    values = snapshot.values if snapshot else result
    is_interrupted = bool(snapshot and snapshot.next)

    return {
        "status": "awaiting_approval" if is_interrupted else values.get("final_status", "failed"),
        "threadId": thread_id,
        "weakTopics": values.get("weak_topics", []),
        "hoursPerWeek": values.get("hours_per_week", hours_per_week),
        "weeks": values.get("weeks", weeks),
        "draftPlan": values.get("draft_plan"),
        "attempts": values.get("attempts", 0),
        "stepsUsed": values.get("step_count", 0),
        "nodeTrace": (
            [*values.get("node_trace", []), "human_approval (paused)"]
            if is_interrupted
            else values.get("node_trace", [])
        ),
        "summary": values.get("summary")
        or (
            "Draft revision plan is ready — please approve or reject before saving."
            if is_interrupted
            else values.get("last_error") or "Agent finished."
        ),
        "error": values.get("last_error"),
    }


@trace_run(name="roundready.agent_resume", run_type="chain")
def resume_revision_agent(
    *,
    thread_id: str,
    decision: Literal["approve", "reject"],
    feedback: str | None = None,
    compiled_graph: Any = None,
) -> dict[str, Any]:
    graph = compiled_graph or _DEFAULT_GRAPH
    config = {"configurable": {"thread_id": thread_id}}
    snapshot = graph.get_state(config)

    if not snapshot or not snapshot.values:
        raise LookupError(f"No paused agent thread found for threadId '{thread_id}'.")
    if not snapshot.next:
        raise LookupError(f"Agent thread '{thread_id}' is already completed.")

    result = graph.invoke(
        Command(resume={"decision": decision, "feedback": feedback}),
        config,
    )
    return {
        "status": result.get("final_status", "rejected"),
        "threadId": thread_id,
        "weakTopics": result.get("weak_topics", []),
        "hoursPerWeek": result.get("hours_per_week", 0),
        "weeks": result.get("weeks", 0),
        "draftPlan": result.get("draft_plan"),
        "attempts": result.get("attempts", 0),
        "stepsUsed": result.get("step_count", 0),
        "nodeTrace": result.get("node_trace", []),
        "summary": result.get("summary", ""),
        "feedback": result.get("approval_feedback"),
    }
