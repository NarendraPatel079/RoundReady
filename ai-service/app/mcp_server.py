"""RoundReady MCP Server (stdio transport).

Exposes RoundReady's validated Phase 4 coaching tools and active prompt catalog
to any MCP-compatible client (RoundReady's own MCP client, Claude Desktop, Cursor, VS Code).

IMPORTANT: Never print() to stdout in this module — stdout carries JSON-RPC frames.
All logs go to stderr.

Run manually:
    .\\.venv\\Scripts\\python -m app.mcp_server
"""

from __future__ import annotations

import json
import logging
import sys
from typing import Any, Literal

from mcp.server.mcpserver import MCPServer
from mcp.server.mcpserver.exceptions import ToolError

from app.prompts import get_prompt_registry
from app.tools.coaching_tools import execute_tool_safely

logging.basicConfig(stream=sys.stderr, level=logging.INFO)
logger = logging.getLogger("roundready.mcp_server")

mcp = MCPServer("RoundReady")


def _unwrap_outcome(name: str, args: dict[str, Any]) -> dict[str, Any]:
    outcome = execute_tool_safely(name, args)
    if not outcome["ok"]:
        raise ToolError(outcome["error"])
    return outcome["result"]


@mcp.tool()
def calculate_study_schedule(
    weak_topics: list[str],
    hours_per_week: float,
    weeks: int = 2,
) -> dict[str, Any]:
    """Compute a balanced weekly revision schedule across weak interview topics."""
    return _unwrap_outcome(
        "calculate_study_schedule",
        {
            "weak_topics": weak_topics,
            "hours_per_week": hours_per_week,
            "weeks": weeks,
        },
    )


@mcp.tool()
def score_readiness(scores: list[int], target_score: int = 8) -> dict[str, Any]:
    """Calculate exact interview readiness metrics from mock interview scores (1-10)."""
    return _unwrap_outcome(
        "score_readiness",
        {"scores": scores, "target_score": target_score},
    )


@mcp.tool()
def estimate_prompt_tokens(text: str, context_budget: int = 8192) -> dict[str, Any]:
    """Estimate token count and context window budget utilization for a text snippet."""
    return _unwrap_outcome(
        "estimate_prompt_tokens",
        {"text": text, "context_budget": context_budget},
    )


@mcp.tool()
def generate_interview_checklist(
    role: str,
    topic: str,
    difficulty: Literal["junior", "mid", "senior"] = "mid",
) -> dict[str, Any]:
    """Generate a structured preparation checklist tailored to role, topic, and seniority."""
    return _unwrap_outcome(
        "generate_interview_checklist",
        {"role": role, "topic": topic, "difficulty": difficulty},
    )


@mcp.resource("roundready://prompts")
def list_prompt_metadata() -> str:
    """Read-only metadata listing active RoundReady prompt keys and versions."""
    registry = get_prompt_registry()
    payload = {
        "source": registry.source,
        "defaultRef": registry.default_ref,
        "prompts": registry.list_active_prompts(),
    }
    return json.dumps(payload, indent=2)


if __name__ == "__main__":
    logger.info("Starting RoundReady MCP server on stdio transport")
    mcp.run(transport="stdio")
