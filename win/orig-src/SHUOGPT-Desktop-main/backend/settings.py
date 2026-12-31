"""Runtime settings for SHUOGPT Core (api.shuogpt.com).

Loaded once at process start via pydantic-settings. Any missing required
value causes fail-fast: the process refuses to boot rather than silently
running with an insecure default. Never hardcode secrets here — real
values come from the environment (systemd `EnvironmentFile=`, docker
`--env-file`, k8s Secret mounted as env, etc.).
"""

from __future__ import annotations

from functools import lru_cache
from typing import Literal

from pydantic import Field, SecretStr, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=None,  # do NOT auto-load .env in production
        env_file_encoding="utf-8",
        case_sensitive=True,
        extra="ignore",
    )

    # ---- Signing / auth ----------------------------------------------------
    # HMAC key for request signing. Must be at least 32 bytes of entropy.
    SECRET_KEY: SecretStr = Field(..., min_length=32)

    # Skew window for signed requests (seconds). Anything older is rejected.
    SIGNATURE_MAX_SKEW_SECONDS: int = Field(default=300, ge=30, le=900)

    # ---- Redis (rate limiting + nonce store) -------------------------------
    REDIS_URL: str = Field(..., pattern=r"^rediss?://")
    REDIS_NAMESPACE: str = Field(default="shuogpt")

    # ---- Rate limiting -----------------------------------------------------
    # Fixed-window counter; per-route overrides live in code.
    RATE_LIMIT_DEFAULT_PER_MINUTE: int = Field(default=60, ge=1, le=10_000)
    RATE_LIMIT_LOGIN_PER_MINUTE: int = Field(default=10, ge=1, le=1_000)

    # ---- Environment / observability --------------------------------------
    ENV: Literal["dev", "staging", "prod"] = "prod"
    LOG_LEVEL: Literal["DEBUG", "INFO", "WARNING", "ERROR"] = "INFO"

    @field_validator("SECRET_KEY")
    @classmethod
    def _reject_placeholder_secret(cls, v: SecretStr) -> SecretStr:
        raw = v.get_secret_value()
        blacklist = {"changeme", "secret", "dev", "test", "shuogpt"}
        if raw.lower() in blacklist:
            raise ValueError("SECRET_KEY looks like a placeholder; refuse to boot")
        return v


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    # Pydantic raises ValidationError with the missing/invalid field name
    # when SECRET_KEY / REDIS_URL are absent. Do not catch it: fail-fast.
    return Settings()  # type: ignore[call-arg]
