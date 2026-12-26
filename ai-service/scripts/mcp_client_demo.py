"""Standalone CLI demo connecting to RoundReady's MCP server over stdio.

Usage (from E:\\projects\\ai-lesson\\ai-service):
    .\\.venv\\Scripts\\python -m scripts.mcp_client_demo
"""

from __future__ import annotations

import asyncio
import json

from app.mcp_client import call_mcp_tool, discover_mcp_capabilities


async def main() -> None:
    print("1. Connecting to RoundReady MCP server (stdio) and discovering capabilities...")
    caps = await discover_mcp_capabilities()
    print(f"   Connected to: {caps['serverName']} (protocol {caps['protocolVersion']})")
    print(f"   Tools ({len(caps['tools'])}): {[t['name'] for t in caps['tools']]}")
    print(f"   Resources ({len(caps['resources'])}): {[r['uri'] for r in caps['resources']]}")

    print("\n2. Calling 'score_readiness' over MCP JSON-RPC...")
    outcome = await call_mcp_tool(
        "score_readiness",
        {"scores": [6, 7, 8, 9], "target_score": 8},
    )
    print(json.dumps(outcome, indent=2))


if __name__ == "__main__":
    asyncio.run(main())
