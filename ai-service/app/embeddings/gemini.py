import asyncio
import logging

from google import genai
from google.genai import errors as genai_errors
from google.genai import types

from app.embeddings.base import EmbeddingProviderError

logger = logging.getLogger(__name__)

# Batch size keeps each free-tier embed_content request well under payload/token limits.
_EMBED_BATCH_SIZE = 32


class GeminiEmbeddingProvider:
    def __init__(self, api_key: str, model_name: str, dimensions: int = 768) -> None:
        if not api_key:
            raise ValueError("GEMINI_API_KEY is required when EMBEDDING_PROVIDER=gemini")
        self.model_name = model_name
        self.dimensions = dimensions
        self._client = genai.Client(api_key=api_key)

    def _embed_batch(self, texts: list[str], task_type: str) -> list[list[float]]:
        config = types.EmbedContentConfig(
            output_dimensionality=self.dimensions,
            task_type=task_type,
        )
        vectors: list[list[float]] = []

        for i in range(0, len(texts), _EMBED_BATCH_SIZE):
            batch = texts[i : i + _EMBED_BATCH_SIZE]
            try:
                response = self._client.models.embed_content(
                    model=self.model_name,
                    contents=batch,
                    config=config,
                )
            except genai_errors.APIError as exc:
                logger.error("Gemini embedding API error (HTTP %s): %s", exc.code, exc.message)
                raise EmbeddingProviderError(
                    f"Gemini embedding error (HTTP {exc.code}): {(exc.message or '').strip()}"
                ) from exc
            except Exception as exc:
                logger.exception("Unexpected embedding provider error")
                raise EmbeddingProviderError(
                    f"Unexpected embedding provider error ({type(exc).__name__})."
                ) from exc

            embeddings = getattr(response, "embeddings", None) or []
            if len(embeddings) != len(batch):
                raise EmbeddingProviderError("Embedding count did not match input batch size.")
            for item in embeddings:
                vectors.append(list(item.values))

        return vectors

    async def embed_documents(self, texts: list[str]) -> list[list[float]]:
        if not texts:
            return []
        return await asyncio.to_thread(self._embed_batch, texts, "RETRIEVAL_DOCUMENT")

    async def embed_query(self, text: str) -> list[float]:
        vectors = await asyncio.to_thread(self._embed_batch, [text], "RETRIEVAL_QUERY")
        return vectors[0]
