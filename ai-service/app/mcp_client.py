"""Official MCP Client connecting to RoundReady's FastMCP server over stdio."""

from __future__ import annotations

import json
import os
import sys
from pathlib import Path
from typing import Any

from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client

_AI_SERVICE_ROOT = Path(__file__).resolve().parents[1]


def _build_server_params() -> StdioServerParameters:
    env = {
        **os.environ,
        "PYTHONPATH": str(_AI_SERVICE_ROOT),
        # Keep stdio subprocess quiet and avoid burning LangSmith quota on discovery handshakes.
        "LANGSMITH_TRACING": "false",
    }
    return StdioServerParameters(
        command=sys.executable,
        args=["-m", "app.mcp_server"],
        env=env,
        cwd=str(_AI_SERVICE_ROOT),
    )


def _extract_content_text(content_items: list[Any]) -> str:
    parts: list[str] = []
    for item in content_items:
        text = getattr(item, "text", None)
        if isinstance(text, str):
            parts.append(text)
    return "\n".join(parts)


async def discover_mcp_capabilities() -> dict[str, Any]:
    """Connects over MCP stdio, runs initialize handshake, lists tools and resources."""
    server_params = _build_server_params()
    async with stdio_client(server_params) as (read, write):
        async with ClientSession(read, write) as session:
            init_result = await session.initialize()
            tools_result = await session.list_tools()
            resources_result = await session.list_resources()

            prompt_resource_data: Any = None
            try:
                read_res = await session.read_resource("roundready://prompts")
                raw_text = _extract_content_text(read_res.contents)
                prompt_resource_data = json.loads(raw_text) if raw_text else None
            except Exception as exc:
                prompt_resource_data = {"error": str(exc)}

            return {
                "transport": "stdio",
                "serverName": init_result.server_info.name,
                "protocolVersion": init_result.protocol_version,
                "tools": [
                    {
                        "name": tool.name,
                        "description": tool.description or "",
                        "inputSchema": tool.input_schema,
                    }
                    for tool in tools_result.tools
                ],
                "resources": [
                    {
                        "uri": str(res.uri),
                        "name": res.name,
                        "description": res.description or "",
                    }
                    for res in resources_result.resources
                ],
                "promptCatalog": prompt_resource_data,
            }


async def call_mcp_tool(name: str, args: dict[str, Any]) -> dict[str, Any]:
    """Connects over MCP stdio and invokes a named tool via JSON-RPC."""
    server_params = _build_server_params()
    async with stdio_client(server_params) as (read, write):
        async with ClientSession(read, write) as session:
            await session.initialize()
            call_result = await session.call_tool(name, args)
            raw_text = _extract_content_text(call_result.content)

            if call_result.is_error:
                return {
                    "ok": False,
                    "transport": "stdio",
                    "name": name,
                    "args": args,
                    "error": raw_text or "MCP tool returned an error.",
                }

            parsed: Any
            try:
                parsed = json.loads(raw_text) if raw_text else {}
            except json.JSONDecodeError:
                parsed = {"text": raw_text}

            return {
                "ok": True,
                "transport": "stdio",
                "name": name,
                "args": args,
                "result": parsed,
            }
