"""Push versioned local prompts to LangSmith Prompt Hub.

Usage (from E:\\projects\\ai-lesson\\ai-service):
    .\\.venv\\Scripts\\python -m scripts.push_prompts --version v1 --tag prod
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

from langchain_core.prompts import ChatPromptTemplate
from langsmith import Client
from langsmith.utils import LangSmithError

from app.config import settings

LOCAL_PROMPTS_PATH = Path(__file__).resolve().parents[1] / "app" / "prompts" / "local_prompts.json"


def push_prompts(version: str, tag: str | None = None) -> None:
    if not settings.langsmith_api_key:
        raise SystemExit("Set LANGSMITH_API_KEY in ai-service/.env before pushing prompts.")

    owner = settings.langsmith_prompt_owner.strip().strip("/")
    catalog = json.loads(LOCAL_PROMPTS_PATH.read_text(encoding="utf-8"))
    client = Client(api_key=settings.langsmith_api_key, api_url=settings.langsmith_endpoint)

    for key, entry in catalog.items():
        versions: dict[str, str] = entry.get("versions", {})
        if version not in versions:
            print(f"Skipping {key}: version {version!r} not found.")
            continue

        template = ChatPromptTemplate.from_messages([
            ("system", versions[version]),
        ])
        commit_tags = [version]
        if tag and tag not in commit_tags:
            commit_tags.append(tag)

        identifier = f"{owner}/{key}" if owner else key
        try:
            url = client.push_prompt(
                identifier,
                object=template,
                is_public=False,
                description=entry.get("description", ""),
                commit_tags=commit_tags,
                commit_description=f"RoundReady {version}",
            )
            print(f"Pushed {identifier} ({', '.join(commit_tags)}) -> {url}")
        except LangSmithError as exc:
            message = str(exc)
            if "No prompt owner specified" in message:
                raise SystemExit(
                    "LangSmith returned 'No prompt owner specified'. Check:\n"
                    "1. Set LANGSMITH_PROMPT_OWNER=<your-handle> in ai-service/.env "
                    "(find or create it in LangSmith -> Prompts / Settings).\n"
                    "2. Verify LANGSMITH_ENDPOINT matches your account region "
                    "(US: https://api.smith.langchain.com, EU: https://eu.api.smith.langchain.com)."
                ) from exc
            raise


def main() -> None:
    parser = argparse.ArgumentParser(description="Push local RoundReady prompts to LangSmith Prompt Hub.")
    parser.add_argument("--version", default="v1", help="Version key from local_prompts.json (e.g. v1, v2).")
    parser.add_argument("--tag", default=None, help="Optional extra commit tag (e.g. prod, staging).")
    args = parser.parse_args()
    push_prompts(args.version, args.tag)


if __name__ == "__main__":
    main()
