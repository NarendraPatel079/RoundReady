import json
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

# Resolve the centralized repo-root config regardless of working directory.
_APP_CONFIG_PATH = Path(__file__).resolve().parents[2] / "app.config.json"


def _load_app_metadata() -> tuple[str, str]:
    try:
        data = json.loads(_APP_CONFIG_PATH.read_text(encoding="utf-8"))
        return str(data.get("name", "RoundReady")), str(data.get("version", "0.1.0"))
    except (OSError, json.JSONDecodeError):
        return "RoundReady", "0.1.0"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    port: int = 8102
    environment: str = "development"
    app_name: str = ""
    app_version: str = ""

    # LLM settings (swappable behind LLMProvider interface)
    llm_provider: str = "gemini"
    gemini_api_key: str = ""
    gemini_model: str = "gemini-3.5-flash-lite"
    default_temperature: float = 0.7
    default_max_output_tokens: int = 1024

    # Shared secret so only backend/ can invoke /v1/* endpoints on the public internet.
    internal_api_key: str = ""

    # Phase 2: Prompt registry ("local" | "remote") & LangSmith tracing
    prompt_registry_source: str = "local"
    prompt_version_ref: str = "v1"
    prompt_cache_ttl_seconds: int = 300
    langsmith_tracing: bool = False
    langsmith_api_key: str = ""
    langsmith_project: str = "roundready"
    langsmith_endpoint: str = "https://aws.api.smith.langchain.com"
    langsmith_prompt_owner: str = ""

    # Phase 3: RAG embeddings & chunking
    embedding_provider: str = "gemini"
    embedding_model: str = "gemini-embedding-001"
    embedding_dimensions: int = 768
    rag_chunk_size: int = 1000
    rag_chunk_overlap: int = 200

    # Phase 4: LangChain tool-calling loop safety cap
    max_tool_steps: int = 3

    # Phase 6: LangGraph agent guardrails
    agent_max_steps: int = 8
    agent_max_retries: int = 2

    # Phase 9: Bounded query-embedding cache (protects free-tier Gemini quota)
    embedding_cache_max_size: int = 256
    embedding_cache_ttl_seconds: int = 600

    def model_post_init(self, __context: object) -> None:
        default_name, default_version = _load_app_metadata()
        if not self.app_name:
            self.app_name = default_name
        if not self.app_version:
            self.app_version = default_version


settings = Settings()
