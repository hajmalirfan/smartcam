from functools import lru_cache
from pathlib import Path

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

# .../smart-eye-screening/backend
BACKEND_DIR = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    """Application settings loaded from environment variables and backend/.env."""

    model_config = SettingsConfigDict(
        env_file=str(BACKEND_DIR / ".env"),
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    app_name: str = "SmartEye API"
    environment: str = "development"
    api_v1_prefix: str = "/api/v1"

    # PostgreSQL database (local or online, e.g. Neon with sslmode=require).
    database_url: str = "postgresql+psycopg2://smarteye:smarteye@127.0.0.1:5432/smarteye"

    # Comma-separated list of origins allowed to call the API from a browser.
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"

    # Where uploaded eye images are stored. Defaults to backend/uploads; on a
    # host with an ephemeral filesystem (e.g. Render) point this at a mounted
    # persistent disk, e.g. UPLOAD_DIR=/var/data/uploads.
    upload_dir: str = str(BACKEND_DIR / "uploads")

    # JWT configuration — override JWT_SECRET_KEY in backend/.env.
    jwt_secret_key: str = "change-me-smarteye-jwt-secret"
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 30
    refresh_token_expire_days: int = 7

    # Login rate limiting.
    login_max_attempts: int = 8
    login_attempt_window_seconds: int = 300

    # ------------------------------------------------------------------
    # Eye screening pipeline (stages 2-4 from the project specification).
    # These are initial, non-clinically-validated values and must be tuned
    # on a labelled validation set before any real-world use.
    # ------------------------------------------------------------------
    ai_model_dir: str = str(BACKEND_DIR / "app" / "ai" / "weights")
    # Confidence thresholds for the three-way decision:
    #   confidence >= accept  -> ACCEPT
    #   review <= confidence < accept -> HUMAN REVIEW
    #   confidence < review   -> REJECT
    ai_accept_threshold: float = 0.90
    ai_review_threshold: float = 0.60
    # The heuristic fallback (used when no trained MobileNetV2 model is
    # installed) may never produce ACCEPT unless this is explicitly enabled.
    ai_allow_unverified_accept: bool = False
    # Stage 2 image-quality thresholds.
    ai_blur_threshold: float = 60.0
    ai_min_brightness: float = 45.0
    ai_max_brightness: float = 210.0
    ai_ear_open_threshold: float = 0.16
    ai_blink_open_threshold: float = 0.55

    # ------------------------------------------------------------------
    # Gemini-powered SmartEye AI Assistant (Interactions API).
    # ------------------------------------------------------------------
    gemini_api_key: str = ""
    gemini_model: str = "gemini-4-hydrogen"
    gemini_api_url: str = "https://generativelanguage.googleapis.com/v1beta/interactions"
    gemini_timeout_seconds: int = 180

    @field_validator("database_url")
    @classmethod
    def _normalize_database_url(cls, value: str) -> str:
        """Accept the URL formats copied from Neon/Render/Heroku dashboards.

        - strips surrounding whitespace and accidental quotes
        - maps postgres:// and postgresql:// to the psycopg2 SQLAlchemy driver
          (explicit postgresql+psycopg2:// URLs are left unchanged)
        """
        url = (value or "").strip().strip('"').strip("'")
        for prefix in ("postgres://", "postgresql://"):
            if url.startswith(prefix):
                return "postgresql+psycopg2://" + url[len(prefix):]
        return url

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
