from __future__ import annotations

import threading
import time
from collections import OrderedDict


class EmbeddingCache:
    """Thread-safe bounded LRU+TTL cache to protect free-tier embedding quotas."""

    def __init__(self, *, max_size: int = 256, ttl_seconds: int = 600) -> None:
        self.max_size = max(0, int(max_size))
        self.ttl_seconds = max(0, int(ttl_seconds))
        self._lock = threading.Lock()
        self._store: OrderedDict[tuple[str, str], tuple[float, list[float]]] = OrderedDict()

    @staticmethod
    def _normalize_key(model: str, text: str) -> tuple[str, str]:
        return (model, " ".join(text.strip().lower().split()))

    def get(self, model: str, text: str) -> list[float] | None:
        if self.max_size == 0 or self.ttl_seconds == 0:
            return None
        key = self._normalize_key(model, text)
        now = time.monotonic()
        with self._lock:
            entry = self._store.get(key)
            if entry is None:
                return None
            expires_at, vector = entry
            if now >= expires_at:
                del self._store[key]
                return None
            self._store.move_to_end(key)
            return list(vector)

    def set(self, model: str, text: str, vector: list[float]) -> None:
        if self.max_size == 0 or self.ttl_seconds == 0:
            return
        key = self._normalize_key(model, text)
        expires_at = time.monotonic() + self.ttl_seconds
        with self._lock:
            self._store[key] = (expires_at, list(vector))
            self._store.move_to_end(key)
            while len(self._store) > self.max_size:
                self._store.popitem(last=False)

    def clear(self) -> None:
        with self._lock:
            self._store.clear()
