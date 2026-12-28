"""Application configuration for GharAudit AI."""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from typing import Any, Literal

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

APP_DIR = Path(__file__).resolve().parent
BACKEND_DIR = APP_DIR.parent
PROJECT_ROOT = BACKEND_DIR.parent

AgentRole = Literal["orchestrator", "subagent"]


class Settings(BaseSettings):
    """Server-side application settings loaded from environment / .env."""

    model_config = SettingsConfigDict(
        env_file=(str(PROJECT_ROOT / ".env"), str(BACKEND_DIR / ".env")),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    GEMINI_API_KEY: str | None = Field(
        default=None,
        description="Server-side Gemini API key. Never expose to frontend.",
    )
    ORCHESTRATOR_MODEL: str = Field(
        default="gemini-4-neon",
        description="Primary orchestrator model.",
    )
    ORCHESTRATOR_THINKING_LEVEL: str = Field(
        default="MEDIUM",
        description="Fixed thinking level for the orchestrator role.",
    )
    SUBAGENT_MODEL: str = Field(
        default="gemini-4-hydrogen",
        description="Primary subagent model.",
    )
    SUBAGENT_THINKING_LEVEL: str = Field(
        default="HIGH",
        description="Fixed thinking level for the subagent role.",
    )
    LIVE_MODEL: str = Field(
        default="gemini-4-live",
        description="Gemini Live API model for real-time audio/video guided inspection.",
    )
    PORT: int = Field(default=8080, description="HTTP server port.")

    @property
    def SOR_DATA_PATH(self) -> Path:
        """Absolute path to the Telangana SoR 2026-27 JSON dataset."""
        return APP_DIR / "data" / "telangana_sor_2026_27.json"

    @property
    def DEMO_MEDIA_DIR(self) -> Path:
        """Absolute path to the demo media directory."""
        return APP_DIR / "data" / "demo"

    @property
    def UPLOADS_DIR(self) -> Path:
        """Absolute path to the uploaded / live-captured media directory."""
        return APP_DIR / "data" / "uploads"

    def get_model_for_role(self, role: AgentRole) -> str:
        """Return the configured model name for an agent role."""
        if role == "orchestrator":
            return self.ORCHESTRATOR_MODEL
        if role == "subagent":
            return self.SUBAGENT_MODEL
        raise ValueError(f"Unsupported agent role: {role!r}")

    def get_thinking_level_for_role(self, role: AgentRole) -> str:
        """Return the fixed thinking level string for an agent role."""
        if role == "orchestrator":
            return self.ORCHESTRATOR_THINKING_LEVEL.upper()
        if role == "subagent":
            return self.SUBAGENT_THINKING_LEVEL.upper()
        raise ValueError(f"Unsupported agent role: {role!r}")


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Return cached application settings singleton."""
    return Settings()


def get_thinking_config(role: AgentRole) -> Any:
    """Return a `google.genai.types.ThinkingConfig` for the given role.

    Lazily imports `google.genai.types` so modules that do not invoke Gemini
    (e.g., deterministic pricing tests) can import `config` without requiring
    an initialized SDK client.
    """
    level = get_settings().get_thinking_level_for_role(role)
    from google.genai import types

    return types.ThinkingConfig(thinking_level=level)


settings = get_settings()
