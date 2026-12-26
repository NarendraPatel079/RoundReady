import io

from docx import Document
from fastapi.testclient import TestClient

from app.config import settings
from app.embeddings.mock import MockEmbeddingProvider
from app.llm.mock import MockLLMProvider
from app.main import create_app
from app.prompts import PromptRegistry
from app.rag.chunker import chunk_sections
from app.rag.extractors import DocumentExtractionError, extract_sections


def _make_client(monkeypatch) -> TestClient:
    monkeypatch.setattr(settings, "internal_api_key", "test-internal-key")
    return TestClient(
        create_app(
            llm_provider=MockLLMProvider(),
            prompt_registry=PromptRegistry(source="local", default_ref="v1"),
            embedding_provider=MockEmbeddingProvider(dimensions=16),
        )
    )


def test_markdown_extraction_preserves_headings_and_chunks() -> None:
    md = b"# React Hooks\n\n" + b"useEffect handles side effects and cleanup. " * 35 + b"\n\n## State\n\nDerive values during render."
    sections = extract_sections("notes.md", md)

    assert [s.section for s in sections] == ["React Hooks", "State"]
    chunks = chunk_sections(sections, chunk_size=200, chunk_overlap=40)
    assert len(chunks) > 2
    assert chunks[0].section == "React Hooks"
    assert chunks[-1].section == "State"


def test_docx_extraction_groups_by_heading() -> None:
    doc = Document()
    doc.add_heading("System Design", level=1)
    doc.add_paragraph("Always clarify latency, scale, and consistency requirements.")
    buf = io.BytesIO()
    doc.save(buf)

    sections = extract_sections("guide.docx", buf.getvalue())
    assert len(sections) == 1
    assert sections[0].section == "System Design"
    assert "consistency" in sections[0].text


def test_extract_rejects_unsupported_extension() -> None:
    try:
        extract_sections("image.png", b"fake-bytes")
        raise AssertionError("Expected DocumentExtractionError")
    except DocumentExtractionError as exc:
        assert "Unsupported" in str(exc)


def test_ingest_and_embed_query_endpoints(monkeypatch) -> None:
    client = _make_client(monkeypatch)

    ingest = client.post(
        "/v1/documents/ingest",
        headers={"X-Internal-Key": "test-internal-key"},
        files={"file": ("study.md", b"# Caching\n\nRedis stores hot keys in memory.", "text/markdown")},
    )
    assert ingest.status_code == 200
    body = ingest.json()
    assert body["sectionCount"] == 1
    assert len(body["chunks"]) == 1
    assert body["chunks"][0]["section"] == "Caching"
    assert len(body["chunks"][0]["embedding"]) == 16

    bad = client.post(
        "/v1/documents/ingest",
        headers={"X-Internal-Key": "test-internal-key"},
        files={"file": ("photo.png", b"1234", "image/png")},
    )
    assert bad.status_code == 400

    embed = client.post(
        "/v1/embeddings/query",
        headers={"X-Internal-Key": "test-internal-key"},
        json={"text": "how does Redis caching work?"},
    )
    assert embed.status_code == 200
    assert len(embed.json()["embedding"]) == 16


def test_rag_chat_switches_prompt_and_sets_grounded_flag(monkeypatch) -> None:
    client = _make_client(monkeypatch)

    with client.stream(
        "POST",
        "/v1/chat/stream",
        headers={"X-Internal-Key": "test-internal-key"},
        json={
            "messages": [{"role": "user", "content": "What does my file say about caching?"}],
            "rag_enabled": True,
            "context_chunks": [
                {
                    "file_name": "study.md",
                    "section": "Caching",
                    "text": "Redis stores hot keys in memory.",
                    "score": 0.88,
                }
            ],
            "rag_low_confidence": False,
        },
    ) as res:
        assert res.status_code == 200
        text = "".join(res.iter_text())

    assert '"promptKey": "roundready-rag-coach"' in text
    assert '"grounded": true' in text
