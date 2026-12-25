"""Application configuration using Pydantic Settings and environment variables."""

from functools import lru_cache
from pathlib import Path
import secrets
from typing import Optional

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

PROJECT_ROOT = Path(__file__).resolve().parents[3]
BACKEND_ROOT = Path(__file__).resolve().parents[2]
_EPHEMERAL_DEV_SECRET = secrets.token_urlsafe(48)


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(str(BACKEND_ROOT / ".env"), str(PROJECT_ROOT / ".env")),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    APP_NAME: str = "Smart College Complaint System API"
    APP_ENV: str = "development"
    DEBUG: bool = False
    API_V1_PREFIX: str = "/api"

    DATABASE_URL: str = f"sqlite:///{(BACKEND_ROOT / 'complaint_system.db').as_posix()}"

    JWT_SECRET_KEY: str = ""
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60

    CORS_ORIGINS: str = "http://localhost:5173,http://127.0.0.1:5173"
    ALLOWED_EMAIL_DOMAINS: str = ""

    BOOTSTRAP_ADMIN_EMAIL: Optional[str] = None
    BOOTSTRAP_ADMIN_PASSWORD: Optional[str] = None
    BOOTSTRAP_ADMIN_NAME: str = "System Administrator"

    DATASET_PATH: str = str(PROJECT_ROOT / "combined_college_complaints_dataset.csv")
    NLP_MODEL_DIR: str = str(BACKEND_ROOT / "model_artifacts")
    CLASSIFIER_CONFIDENCE_THRESHOLD: float = 0.55
    DUPLICATE_SIMILARITY_THRESHOLD: float = 0.80
    ENABLE_SENTIMENT_ANALYSIS: bool = False

    ENABLE_SCHEDULER: bool = False
    DAILY_REPORT_CRON_HOUR: int = 23
    DAILY_REPORT_CRON_MINUTE: int = 55
    MONTHLY_REPORT_CRON_DAY: int = 1
    MONTHLY_REPORT_CRON_HOUR: int = 0
    MONTHLY_REPORT_CRON_MINUTE: int = 15

    ENABLE_GEMINI_REPORTING: bool = False
    GEMINI_API_KEY: Optional[str] = None
    GEMINI_MODEL: str = "gemini-2.5-flash"

    # Email notifications via SMTP (disabled by default)
    ENABLE_EMAIL_NOTIFICATIONS: bool = False
    ENABLE_ADMIN_CRITICAL_ALERTS: bool = True
    SMTP_HOST: str = ""
    SMTP_PORT: int = 587
    SMTP_USERNAME: str = ""
    SMTP_PASSWORD: str = ""
    SMTP_SENDER_EMAIL: str = ""
    SMTP_USE_TLS: bool = True
    SMTP_USE_SSL: bool = False
    SMTP_TIMEOUT_SECONDS: int = 10
    ADMIN_ALERT_EMAILS: str = ""

    @field_validator("CLASSIFIER_CONFIDENCE_THRESHOLD", "DUPLICATE_SIMILARITY_THRESHOLD")
    @classmethod
    def validate_probability_threshold(cls, value: float) -> float:
        if not 0.0 <= value <= 1.0:
            raise ValueError("Threshold must be between 0.0 and 1.0")
        return value

    def get_jwt_secret(self) -> str:
        secret = (self.JWT_SECRET_KEY or "").strip()
        placeholder_prefixes = ("CHANGE_ME", "YOUR_", "REPLACE_")
        if not secret or secret.startswith(placeholder_prefixes):
            if self.APP_ENV.lower() == "production":
                raise RuntimeError("JWT_SECRET_KEY must be configured with a strong secret in production.")
            return _EPHEMERAL_DEV_SECRET
        if self.APP_ENV.lower() == "production" and len(secret) < 32:
            raise RuntimeError("JWT_SECRET_KEY must be at least 32 characters in production.")
        return secret

    def cors_origins_list(self) -> list[str]:
        return [origin.strip() for origin in self.CORS_ORIGINS.split(",") if origin.strip()]

    def allowed_email_domains_list(self) -> list[str]:
        return [d.strip().lower().lstrip("@") for d in self.ALLOWED_EMAIL_DOMAINS.split(",") if d.strip()]

    def admin_alert_emails_list(self) -> list[str]:
        return [e.strip().lower() for e in self.ADMIN_ALERT_EMAILS.split(",") if e.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
