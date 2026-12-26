from __future__ import annotations

import json
from typing import Any, Literal

from langchain_core.tools import BaseTool, tool
from pydantic import ValidationError

from app.tools.schemas import (
    InterviewChecklistInput,
    ReadinessScoreInput,
    StudyScheduleInput,
    TokenBudgetInput,
)


@tool(args_schema=StudyScheduleInput)
def calculate_study_schedule(
    weak_topics: list[str],
    hours_per_week: float,
    weeks: int = 2,
) -> dict[str, Any]:
    """Compute a balanced weekly revision schedule across weak interview topics."""
    cleaned_topics = [t.strip() for t in weak_topics if t.strip()]
    if not cleaned_topics:
        raise ValueError("weak_topics must include at least one non-empty topic.")

    total_hours = round(hours_per_week * weeks, 2)
    hours_per_topic = round(total_hours / len(cleaned_topics), 2)
    weekly_plan: list[dict[str, Any]] = []

    for week_num in range(1, weeks + 1):
        allocations: list[dict[str, Any]] = []
        per_topic_this_week = round(hours_per_week / len(cleaned_topics), 2)
        for topic in cleaned_topics:
            allocations.append({
                "topic": topic,
                "hours": per_topic_this_week,
                "focus": "Core concepts & examples" if week_num == 1 else "Timed mock Q&A & trade-offs",
            })
        weekly_plan.append({"week": week_num, "total_hours": hours_per_week, "allocations": allocations})

    return {
        "total_hours": total_hours,
        "hours_per_topic": hours_per_topic,
        "topic_count": len(cleaned_topics),
        "weekly_plan": weekly_plan,
    }


@tool(args_schema=ReadinessScoreInput)
def score_readiness(scores: list[int], target_score: int = 8) -> dict[str, Any]:
    """Calculate exact interview readiness metrics from mock interview scores (1-10)."""
    for value in scores:
        if value < 1 or value > 10:
            raise ValueError(f"Every score must be between 1 and 10 (got {value}).")

    avg = round(sum(scores) / len(scores), 2)
    gap = round(max(0.0, target_score - avg), 2)
    if avg >= target_score:
        verdict = "Interview ready — keep sharpening edge cases under time pressure."
    elif gap <= 1.5:
        verdict = "Close to target — focus on recurring gaps and structured trade-offs."
    else:
        verdict = "Needs targeted revision — practice fundamentals and mock answers daily."

    return {
        "attempt_count": len(scores),
        "average_score": avg,
        "min_score": min(scores),
        "max_score": max(scores),
        "target_score": target_score,
        "gap_to_target": gap,
        "verdict": verdict,
    }


@tool(args_schema=TokenBudgetInput)
def estimate_prompt_tokens(text: str, context_budget: int = 8192) -> dict[str, Any]:
    """Estimate token count and context window budget utilization for a text snippet."""
    estimated_tokens = max(1, (len(text) + 3) // 4)
    percent_used = round((estimated_tokens / context_budget) * 100, 2)
    return {
        "characters": len(text),
        "estimated_tokens": estimated_tokens,
        "context_budget": context_budget,
        "percent_used": percent_used,
        "fits_budget": estimated_tokens <= context_budget,
    }


@tool(args_schema=InterviewChecklistInput)
def generate_interview_checklist(
    role: str,
    topic: str,
    difficulty: Literal["junior", "mid", "senior"] = "mid",
) -> dict[str, Any]:
    """Generate a structured preparation checklist tailored to role, topic, and seniority."""
    depth_items = {
        "junior": [
            f"Explain the core purpose of {topic} in plain English.",
            f"Walk through a simple working example of {topic} for a {role} role.",
            "Name two common mistakes beginners make and how to spot them.",
        ],
        "mid": [
            f"Explain how {topic} works under the hood with concrete examples.",
            "Compare two common approaches and state clear trade-offs.",
            "Describe error handling, testing strategy, and one real debugging scenario.",
        ],
        "senior": [
            f"Justify architectural trade-offs for {topic} at production scale ({role}).",
            "Identify failure modes, security risks, latency bottlenecks, and observability needs.",
            "Propose a pragmatic v1 rollout and explain what you would defer.",
        ],
    }
    return {
        "role": role,
        "topic": topic,
        "difficulty": difficulty,
        "checklist": [
            {"id": idx, "item": text}
            for idx, text in enumerate(depth_items[difficulty], start=1)
        ],
    }


COACHING_TOOLS: list[BaseTool] = [
    calculate_study_schedule,
    score_readiness,
    estimate_prompt_tokens,
    generate_interview_checklist,
]

TOOL_MAP: dict[str, BaseTool] = {t.name: t for t in COACHING_TOOLS}


def list_tool_specs() -> list[dict[str, Any]]:
    specs: list[dict[str, Any]] = []
    for item in COACHING_TOOLS:
        schema = (
            item.args_schema.model_json_schema()
            if item.args_schema is not None and hasattr(item.args_schema, "model_json_schema")
            else {}
        )
        specs.append({
            "name": item.name,
            "description": item.description,
            "inputSchema": schema,
        })
    return specs


def execute_tool_safely(name: str, args: dict[str, Any]) -> dict[str, Any]:
    """Validates input against the tool's Pydantic schema and executes without crashing."""
    selected = TOOL_MAP.get(name)
    if selected is None:
        return {
            "ok": False,
            "name": name,
            "args": args,
            "error": f"Unknown tool '{name}'. Available tools: {', '.join(TOOL_MAP.keys())}.",
        }

    try:
        output = selected.invoke(args)
        return {"ok": True, "name": name, "args": args, "result": output}
    except ValidationError as exc:
        issues = [
            f"{'.'.join(str(p) for p in err['loc'])}: {err['msg']}"
            for err in exc.errors()
        ]
        return {
            "ok": False,
            "name": name,
            "args": args,
            "error": f"Validation failed — {'; '.join(issues)}",
        }
    except ValueError as exc:
        return {
            "ok": False,
            "name": name,
            "args": args,
            "error": f"Validation failed — {exc}",
        }
    except Exception as exc:
        return {
            "ok": False,
            "name": name,
            "args": args,
            "error": f"Tool execution error ({type(exc).__name__}).",
        }


def serialize_tool_output(outcome: dict[str, Any]) -> str:
    if outcome["ok"]:
        return json.dumps(outcome["result"])
    return json.dumps({"error": outcome["error"]})
