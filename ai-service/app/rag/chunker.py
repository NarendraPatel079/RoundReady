from __future__ import annotations

from dataclasses import dataclass

from app.rag.extractors import SectionText


@dataclass(frozen=True)
class TextChunk:
    chunk_index: int
    section: str
    text: str


def _split_text_with_overlap(text: str, chunk_size: int, chunk_overlap: int) -> list[str]:
    cleaned = text.strip()
    if not cleaned:
        return []
    if len(cleaned) <= chunk_size:
        return [cleaned]

    chunks: list[str] = []
    start = 0
    total = len(cleaned)
    safe_overlap = min(chunk_overlap, max(0, chunk_size - 1))

    while start < total:
        end = min(total, start + chunk_size)
        if end < total:
            # Prefer snapping to a paragraph, newline, or space boundary for cleaner embeddings.
            para_break = cleaned.rfind("\n\n", start + chunk_size // 2, end)
            line_break = cleaned.rfind("\n", start + chunk_size // 2, end)
            space_break = cleaned.rfind(" ", start + chunk_size // 2, end)
            best_break = max(para_break, line_break, space_break)
            if best_break > start:
                end = best_break

        piece = cleaned[start:end].strip()
        if piece:
            chunks.append(piece)

        if end >= total:
            break
        start = max(start + 1, end - safe_overlap)

    return chunks


def chunk_sections(
    sections: list[SectionText],
    *,
    chunk_size: int = 1000,
    chunk_overlap: int = 200,
) -> list[TextChunk]:
    results: list[TextChunk] = []
    chunk_index = 0

    for item in sections:
        for piece in _split_text_with_overlap(item.text, chunk_size, chunk_overlap):
            results.append(
                TextChunk(
                    chunk_index=chunk_index,
                    section=item.section,
                    text=piece,
                )
            )
            chunk_index += 1

    return results
