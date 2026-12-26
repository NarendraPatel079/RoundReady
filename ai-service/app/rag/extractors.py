from __future__ import annotations

import io
import re
from dataclasses import dataclass
from pathlib import Path

from docx import Document
from pypdf import PdfReader

ALLOWED_EXTENSIONS = {".pdf", ".docx", ".txt", ".md"}
_MD_HEADING_RE = re.compile(r"^(#{1,6})\s+(.*\S)\s*$")


class DocumentExtractionError(ValueError):
    """Raised when an uploaded file is unsupported, unreadable, or contains no text."""


@dataclass(frozen=True)
class SectionText:
    section: str
    text: str


def _extract_pdf(content: bytes) -> list[SectionText]:
    try:
        reader = PdfReader(io.BytesIO(content))
    except Exception as exc:
        raise DocumentExtractionError("Could not read PDF file.") from exc

    sections: list[SectionText] = []
    for index, page in enumerate(reader.pages, start=1):
        extracted = (page.extract_text() or "").strip()
        if extracted:
            sections.append(SectionText(section=f"Page {index}", text=extracted))
    return sections


def _extract_docx(content: bytes) -> list[SectionText]:
    try:
        doc = Document(io.BytesIO(content))
    except Exception as exc:
        raise DocumentExtractionError("Could not read DOCX file.") from exc

    sections: list[SectionText] = []
    current_heading = "Document start"
    buffer: list[str] = []

    for para in doc.paragraphs:
        text = para.text.strip()
        if not text:
            continue
        style_name = (para.style.name if para.style else "") or ""
        if style_name.lower().startswith("heading"):
            if buffer:
                sections.append(SectionText(section=current_heading, text="\n".join(buffer)))
                buffer = []
            current_heading = text[:120]
        else:
            buffer.append(text)

    if buffer:
        sections.append(SectionText(section=current_heading, text="\n".join(buffer)))
    return sections


def _extract_markdown(text: str) -> list[SectionText]:
    sections: list[SectionText] = []
    current_heading = "Introduction"
    buffer: list[str] = []

    for line in text.splitlines():
        match = _MD_HEADING_RE.match(line)
        if match:
            if buffer:
                body = "\n".join(buffer).strip()
                if body:
                    sections.append(SectionText(section=current_heading, text=body))
                buffer = []
            current_heading = match.group(2).strip()[:120]
        else:
            buffer.append(line)

    if buffer:
        body = "\n".join(buffer).strip()
        if body:
            sections.append(SectionText(section=current_heading, text=body))
    return sections


def _extract_plain_text(text: str) -> list[SectionText]:
    stripped = text.strip()
    if not stripped:
        return []
    return [SectionText(section="Full text", text=stripped)]


_ZIP_MAGIC_PREFIXES = (b"PK\x03\x04", b"PK\x05\x06", b"PK\x07\x08")


def _verify_magic_bytes(ext: str, content: bytes) -> None:
    """Rejects renamed/spoofed files before handing bytes to document parsers."""
    if ext == ".pdf":
        if not content.startswith(b"%PDF-"):
            raise DocumentExtractionError("Invalid PDF signature. File must be a real PDF.")
    elif ext == ".docx":
        if not content.startswith(_ZIP_MAGIC_PREFIXES):
            raise DocumentExtractionError("Invalid DOCX signature. File must be a real DOCX.")
    elif ext in {".txt", ".md"}:
        if b"\x00" in content[:4096]:
            raise DocumentExtractionError("Text/Markdown file contains unexpected binary bytes.")


def extract_sections(filename: str, content: bytes) -> list[SectionText]:
    ext = Path(filename).suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise DocumentExtractionError(
            f"Unsupported file type '{ext or 'unknown'}'. Allowed: PDF, DOCX, TXT, MD."
        )
    if not content:
        raise DocumentExtractionError("Uploaded file is empty.")
    _verify_magic_bytes(ext, content)

    if ext == ".pdf":
        sections = _extract_pdf(content)
    elif ext == ".docx":
        sections = _extract_docx(content)
    else:
        try:
            decoded = content.decode("utf-8")
        except UnicodeDecodeError:
            decoded = content.decode("latin-1", errors="replace")
        sections = _extract_markdown(decoded) if ext == ".md" else _extract_plain_text(decoded)

    if not sections:
        raise DocumentExtractionError(
            "No readable text found in this file (scanned image PDFs need OCR)."
        )
    return sections
