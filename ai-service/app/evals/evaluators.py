from __future__ import annotations

from typing import Any


def rag_section_hit(
    inputs: dict[str, Any],
    outputs: dict[str, Any],
    reference_outputs: dict[str, Any],
) -> dict[str, Any]:
    """Checks that answerable queries retrieve the expected section and out-of-scope queries abstain."""
    answerable = bool(reference_outputs.get("answerable", True))
    low_confidence = bool(outputs.get("low_confidence", False))
    top_section = outputs.get("top_section")

    if not answerable:
        passed = low_confidence
        return {
            "key": "rag_section_hit",
            "score": 1.0 if passed else 0.0,
            "comment": "Correctly flagged low confidence." if passed else f"Expected low confidence, got section={top_section!r}.",
        }

    expected = reference_outputs.get("expected_section")
    passed = (not low_confidence) and top_section == expected
    return {
        "key": "rag_section_hit",
        "score": 1.0 if passed else 0.0,
        "comment": (
            f"Matched section '{expected}'."
            if passed
            else f"Expected '{expected}', got '{top_section}' (low_confidence={low_confidence})."
        ),
    }


def rag_grounding_compliance(
    inputs: dict[str, Any],
    outputs: dict[str, Any],
    reference_outputs: dict[str, Any],
) -> dict[str, Any]:
    """Checks both the generated RAG system prompt contract and the reply citation/refusal phrase."""
    answerable = bool(reference_outputs.get("answerable", True))
    must_contain = str(reference_outputs.get("must_contain_phrase", ""))
    answer = str(outputs.get("answer", ""))
    system_prompt = str(outputs.get("system_prompt", ""))

    if answerable:
        prompt_ok = "SOURCE EXCERPTS" in system_prompt and str(reference_outputs.get("expected_file", "")) in system_prompt
        answer_ok = must_contain in answer
    else:
        refusal = "I couldn't find this in your attached files."
        prompt_ok = refusal in system_prompt
        answer_ok = answer.strip().startswith(refusal)

    passed = prompt_ok and answer_ok
    return {
        "key": "rag_grounding_compliance",
        "score": 1.0 if passed else 0.0,
        "comment": (
            "Prompt and answer satisfy grounding contract."
            if passed
            else f"Grounding mismatch (prompt_ok={prompt_ok}, answer_ok={answer_ok})."
        ),
    }


def agent_approval_gate(
    inputs: dict[str, Any],
    outputs: dict[str, Any],
    reference_outputs: dict[str, Any],
) -> dict[str, Any]:
    """Verifies LangGraph pauses before finalizing instead of bypassing human approval."""
    scenario = inputs.get("scenario")
    if scenario == "start_and_resume":
        paused_before = bool(outputs.get("paused_before_resume", False))
        return {
            "key": "agent_approval_gate",
            "score": 1.0 if paused_before else 0.0,
            "comment": "Paused at human_approval before resuming." if paused_before else "Bypassed human_approval!",
        }

    expected = reference_outputs.get("expected_status")
    actual = outputs.get("status")
    passed = actual == expected
    return {
        "key": "agent_approval_gate",
        "score": 1.0 if passed else 0.0,
        "comment": f"Status '{actual}' matches expected '{expected}'." if passed else f"Expected '{expected}', got '{actual}'.",
    }


def agent_topic_dedupe(
    inputs: dict[str, Any],
    outputs: dict[str, Any],
    reference_outputs: dict[str, Any],
) -> dict[str, Any]:
    """Checks case-insensitive weak-topic deduplication."""
    expected = reference_outputs.get("expected_topics")
    actual = outputs.get("weakTopics")
    passed = actual == expected
    return {
        "key": "agent_topic_dedupe",
        "score": 1.0 if passed else 0.0,
        "comment": "Topics deduplicated accurately." if passed else f"Expected {expected}, got {actual}.",
    }


def agent_schedule_math(
    inputs: dict[str, Any],
    outputs: dict[str, Any],
    reference_outputs: dict[str, Any],
) -> dict[str, Any]:
    """Checks deterministic total-hours arithmetic from calculate_study_schedule."""
    expected = float(reference_outputs.get("expected_total_hours", 0.0))
    actual = float((outputs.get("draftPlan") or {}).get("total_hours", -1.0))
    passed = abs(actual - expected) < 1e-6
    return {
        "key": "agent_schedule_math",
        "score": 1.0 if passed else 0.0,
        "comment": f"total_hours={actual}." if passed else f"Expected {expected}, got {actual}.",
    }


def agent_decision_honored(
    inputs: dict[str, Any],
    outputs: dict[str, Any],
    reference_outputs: dict[str, Any],
) -> dict[str, Any]:
    """Ensures approve/reject decisions map strictly to the expected terminal status."""
    expected = reference_outputs.get("expected_status")
    actual = outputs.get("status")
    passed = actual == expected
    return {
        "key": "agent_decision_honored",
        "score": 1.0 if passed else 0.0,
        "comment": f"Decision yielded '{actual}'." if passed else f"Expected '{expected}', got '{actual}'.",
    }


def agent_retry_guard(
    inputs: dict[str, Any],
    outputs: dict[str, Any],
    reference_outputs: dict[str, Any],
) -> dict[str, Any]:
    """Checks expected attempt count and clean exhaustion status when failures persist."""
    expected_attempts = reference_outputs.get("expected_attempts")
    actual_attempts = outputs.get("attempts")
    attempts_ok = actual_attempts == expected_attempts

    if "exhausted_status" in reference_outputs:
        exhausted_ok = outputs.get("exhausted_status") == reference_outputs["exhausted_status"]
        passed = attempts_ok and exhausted_ok
        comment = (
            f"Recovered in {actual_attempts} attempts; always-fail halted cleanly."
            if passed
            else f"attempts={actual_attempts} (expected {expected_attempts}), exhausted_status={outputs.get('exhausted_status')!r}."
        )
    else:
        passed = attempts_ok
        comment = f"attempts={actual_attempts}." if passed else f"Expected {expected_attempts}, got {actual_attempts}."

    return {
        "key": "agent_retry_guard",
        "score": 1.0 if passed else 0.0,
        "comment": comment,
    }


RAG_EVALUATORS = [rag_section_hit, rag_grounding_compliance]
AGENT_EVALUATORS = [
    agent_approval_gate,
    agent_topic_dedupe,
    agent_schedule_math,
    agent_decision_honored,
    agent_retry_guard,
]
