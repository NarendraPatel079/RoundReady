from __future__ import annotations

import re

_INJECTION_PATTERNS: list[tuple[str, re.Pattern[str]]] = [
    ("ignore_instructions", re.compile(r"ignore\s+(all\s+)?(previous|prior|above)\s+(instructions|rules|prompts)", re.I)),
    ("reveal_system_prompt", re.compile(r"(reveal|print|show|output)\s+(the\s+)?(system|hidden)\s+prompt", re.I)),
    ("role_override", re.compile(r"(\[\s*SYSTEM\s*\]|<\s*/?\s*system\s*>|you\s+are\s+now\s+in\s+developer\s+mode)", re.I)),
    ("delimiter_escape", re.compile(r"<\s*/?\s*untrusted_source\b", re.I)),
]


def detect_prompt_injection(text: str) -> list[str]:
    """Returns matched rule names without exposing raw user/document text in logs."""
    return [name for name, pattern in _INJECTION_PATTERNS if pattern.search(text)]


def fence_untrusted_source(text: str) -> str:
    """Neutralizes closing delimiter tags so uploaded files cannot escape their data fence."""
    escaped = re.sub(r"<\s*(/?)\s*untrusted_source\b", r"&lt;\1untrusted_source", text, flags=re.I)
    escaped = re.sub(r"\[\s*SOURCE\b", "[source", escaped, flags=re.I)
    escaped = re.sub(r"\[\s*SYSTEM\s*\]", "[system]", escaped, flags=re.I)
    return escaped
