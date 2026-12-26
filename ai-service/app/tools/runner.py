from __future__ import annotations

import logging
import re
from typing import Any, Protocol

from langchain_core.messages import AIMessage, BaseMessage, HumanMessage, SystemMessage, ToolMessage

from app.llm.base import LLMProviderError, LLMQuotaError
from app.tools.coaching_tools import (
    COACHING_TOOLS,
    execute_tool_safely,
    serialize_tool_output,
)
from app.tracing import attach_trace_metadata, trace_run

logger = logging.getLogger(__name__)


def _extract_text_content(content: Any) -> str:
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        parts: list[str] = []
        for item in content:
            if isinstance(item, str):
                parts.append(item)
            elif isinstance(item, dict) and isinstance(item.get("text"), str):
                parts.append(item["text"])
        return "".join(parts)
    return str(content or "")


class ToolCallingRunner(Protocol):
    model_name: str

    async def run(
        self,
        *,
        user_message: str,
        system_prompt: str,
        temperature: float,
        max_steps: int,
    ) -> dict[str, Any]: ...


class LangChainToolRunner:
    """Runs a bounded LangChain bind_tools() loop using ChatGoogleGenerativeAI."""

    def __init__(self, api_key: str, model_name: str) -> None:
        if not api_key:
            raise ValueError("GEMINI_API_KEY is required when LLM_PROVIDER=gemini")
        self.api_key = api_key
        self.model_name = model_name

    @trace_run(name="roundready.tool_calling_loop", run_type="chain")
    async def run(
        self,
        *,
        user_message: str,
        system_prompt: str,
        temperature: float,
        max_steps: int,
    ) -> dict[str, Any]:
        from langchain_google_genai import ChatGoogleGenerativeAI

        llm = ChatGoogleGenerativeAI(
            model=self.model_name,
            google_api_key=self.api_key,
            temperature=temperature,
        )
        llm_with_tools = llm.bind_tools(COACHING_TOOLS)
        messages: list[BaseMessage] = [
            SystemMessage(content=system_prompt),
            HumanMessage(content=user_message),
        ]
        tool_traces: list[dict[str, Any]] = []
        steps_used = 0
        final_reply = ""

        try:
            for step in range(1, max(1, max_steps) + 1):
                steps_used = step
                ai_msg: AIMessage = await llm_with_tools.ainvoke(messages)
                messages.append(ai_msg)

                tool_calls = getattr(ai_msg, "tool_calls", None) or []
                if not tool_calls:
                    final_reply = _extract_text_content(ai_msg.content).strip()
                    break

                for call in tool_calls:
                    call_name = str(call.get("name", ""))
                    call_args = call.get("args") if isinstance(call.get("args"), dict) else {}
                    call_id = str(call.get("id") or f"call_{step}_{len(tool_traces)}")

                    outcome = execute_tool_safely(call_name, call_args)
                    tool_traces.append(outcome)
                    messages.append(
                        ToolMessage(
                            content=serialize_tool_output(outcome),
                            tool_call_id=call_id,
                        )
                    )
            else:
                final_reply = (
                    "I reached the maximum tool step limit before finishing. "
                    "Here are the tool results collected so far — please try narrowing your request."
                )
        except Exception as exc:
            msg = str(exc)
            if "429" in msg or "RESOURCE_EXHAUSTED" in msg:
                logger.warning("Gemini tool-calling rate limit: %s", msg)
                raise LLMQuotaError(
                    "Gemini free-tier rate limit reached. Wait a minute and try again."
                ) from exc
            logger.exception("LangChain tool-calling failed")
            raise LLMProviderError(f"Tool-calling LLM error: {msg}") from exc

        attach_trace_metadata({
            "model": self.model_name,
            "temperature": temperature,
            "tool_calls_count": len(tool_traces),
            "steps_used": steps_used,
        })
        return {
            "reply": final_reply or "Tool execution completed.",
            "toolCalls": tool_traces,
            "stepsUsed": steps_used,
            "model": self.model_name,
        }


class MockToolRunner:
    """Deterministic tool runner for offline pytest and LLM_PROVIDER=mock demos."""

    def __init__(self, model_name: str = "mock-tools") -> None:
        self.model_name = model_name

    async def run(
        self,
        *,
        user_message: str,
        system_prompt: str,
        temperature: float,
        max_steps: int,
    ) -> dict[str, Any]:
        lower = user_message.lower()
        traces: list[dict[str, Any]] = []

        if "score" in lower or "readiness" in lower:
            nums = [int(n) for n in re.findall(r"\b(?:10|[1-9])\b", lower)][:6] or [6, 7, 8]
            outcome = execute_tool_safely(
                "score_readiness",
                {"scores": nums, "target_score": 8},
            )
            traces.append(outcome)
            reply = (
                f"Using `score_readiness`, your average score is **{outcome['result']['average_score']}/10** "
                f"(gap: **{outcome['result']['gap_to_target']}**). {outcome['result']['verdict']}"
                if outcome["ok"]
                else outcome["error"]
            )
        elif "token" in lower:
            outcome = execute_tool_safely(
                "estimate_prompt_tokens",
                {"text": user_message, "context_budget": 8192},
            )
            traces.append(outcome)
            reply = (
                f"Estimated **{outcome['result']['estimated_tokens']} tokens** "
                f"({outcome['result']['percent_used']}% of the 8,192 budget)."
                if outcome["ok"]
                else outcome["error"]
            )
        elif "checklist" in lower:
            outcome = execute_tool_safely(
                "generate_interview_checklist",
                {"role": "Full-Stack Engineer", "topic": "RAG Architecture", "difficulty": "senior"},
            )
            traces.append(outcome)
            reply = "Generated a structured senior RAG Architecture checklist using `generate_interview_checklist`."
        else:
            outcome = execute_tool_safely(
                "calculate_study_schedule",
                {"weak_topics": ["React Hooks", "Redis"], "hours_per_week": 6, "weeks": 2},
            )
            traces.append(outcome)
            reply = (
                f"Built a **{outcome['result']['total_hours']}-hour** revision schedule "
                f"(**{outcome['result']['hours_per_topic']} hrs/topic**) using `calculate_study_schedule`."
                if outcome["ok"]
                else outcome["error"]
            )

        return {
            "reply": reply,
            "toolCalls": traces,
            "stepsUsed": min(2, max(1, max_steps)),
            "model": self.model_name,
        }
