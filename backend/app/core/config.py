from functools import lru_cache
from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings loaded from backend environment variables."""

    app_name: str = "FitTrack AI"
    app_env: str = "development"
    api_v1_prefix: str = "/api/v1"

    database_url: str = "postgresql+psycopg://postgres@127.0.0.1:5432/fittrack_ai"
    test_database_url: str = "postgresql+psycopg://postgres@127.0.0.1:5432/fittrack_ai_test"

    jwt_secret_key: str = "change-this-secret-in-env"
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 1440

    cors_origins: list[str] = ["http://localhost:5173", "http://127.0.0.1:5173"]

    gemini_api_key: str = ""
    gemini_model: str = "gemini-3.5-flash-lite"

    @field_validator("database_url", "test_database_url", mode="before")
    @classmethod
    def normalize_psycopg_scheme(cls, value: str) -> str:
        if isinstance(value, str):
            trimmed = value.strip()
            if trimmed.startswith("postgres://"):
                return "postgresql+psycopg://" + trimmed[len("postgres://") :]
            if trimmed.startswith("postgresql://"):
                return "postgresql+psycopg://" + trimmed[len("postgresql://") :]
        return value

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )


@lru_cache
def get_settings() -> Settings:
    """Cache settings instance so environment parsing runs once per process."""
    return Settings()
