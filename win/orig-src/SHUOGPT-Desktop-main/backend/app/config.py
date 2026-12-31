"""Runtime configuration for the SHUOGPT backend.

Values are module-level so tests can monkeypatch them (see test_security.py).
"""

from __future__ import annotations

import os

ENVIRONMENT: str = os.getenv("ENVIRONMENT", "development")
JWT_SECRET: str = os.getenv("JWT_SECRET", "change-this-demo-secret-123")

# Known-insecure demo secrets that must never ship to production.
_DEMO_SECRETS = {
    "change-this-demo-secret-123",
    "change-me",
    "secret",
    "",
}


def validate_runtime_security() -> None:
    """Fail-fast guard called on FastAPI startup.

    Raises RuntimeError when ENVIRONMENT == 'production' but JWT_SECRET is
    still a placeholder / demo value.
    """
    if ENVIRONMENT == "production" and JWT_SECRET in _DEMO_SECRETS:
        raise RuntimeError(
            "Production requires a random JWT_SECRET (32+ bytes). "
            "Set JWT_SECRET env var before boot."
        )
