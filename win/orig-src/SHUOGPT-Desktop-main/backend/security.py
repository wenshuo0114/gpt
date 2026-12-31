"""HMAC request signing + verification for SHUOGPT Core.

Design:
    signature = HMAC-SHA256(
        secret,
        f"{method}\n{path}\n{timestamp}\n{nonce}\n{sha256(body)}"
    )

Client sends headers:
    X-Signature: hex digest
    X-Timestamp: unix seconds (int)
    X-Nonce:     >=16 chars, <=64 chars, [A-Za-z0-9_-]

Server rejects if:
    - any header missing or malformed
    - timestamp skew exceeds SIGNATURE_MAX_SKEW_SECONDS
    - nonce has been seen inside the skew window (replay)
    - HMAC does not match (constant-time compare)

The body hash is over the raw request bytes — never re-serialize JSON.
"""

from __future__ import annotations

import hashlib
import hmac
import logging
import re
import time
from dataclasses import dataclass
from typing import Protocol

from .settings import get_settings

logger = logging.getLogger(__name__)

_NONCE_RE = re.compile(r"^[A-Za-z0-9_\-]{16,64}$")


class NonceStore(Protocol):
    """Small surface so tests can stub without a Redis dependency."""

    async def claim(self, key: str, ttl_seconds: int) -> bool: ...


@dataclass(frozen=True)
class SignatureError(Exception):
    reason: str
    http_status: int = 401

    def __str__(self) -> str:  # pragma: no cover - trivial
        return self.reason


def _body_digest(body: bytes) -> str:
    return hashlib.sha256(body or b"").hexdigest()


def _canonical(method: str, path: str, timestamp: str, nonce: str, body: bytes) -> bytes:
    return f"{method.upper()}\n{path}\n{timestamp}\n{nonce}\n{_body_digest(body)}".encode()


def sign(*, method: str, path: str, timestamp: int, nonce: str, body: bytes) -> str:
    """Producer helper — used by internal clients and tests."""
    settings = get_settings()
    mac = hmac.new(
        settings.SECRET_KEY.get_secret_value().encode(),
        _canonical(method, path, str(timestamp), nonce, body),
        hashlib.sha256,
    )
    return mac.hexdigest()


async def verify_signature(
    *,
    method: str,
    path: str,
    headers: dict[str, str],
    body: bytes,
    nonce_store: NonceStore,
    now: float | None = None,
) -> None:
    """Raise SignatureError on any failure. Return None on success.

    Headers are looked up case-insensitively; pass a plain dict from the
    request or the framework's Headers wrapper coerced via `dict(...)`.
    """
    settings = get_settings()
    lower = {k.lower(): v for k, v in headers.items()}

    sig = lower.get("x-signature")
    ts = lower.get("x-timestamp")
    nonce = lower.get("x-nonce")

    if not sig or not ts or not nonce:
        raise SignatureError("missing signature headers")

    if not _NONCE_RE.match(nonce):
        raise SignatureError("malformed nonce")

    try:
        ts_int = int(ts)
    except (TypeError, ValueError):
        raise SignatureError("malformed timestamp") from None

    current = now if now is not None else time.time()
    skew = abs(current - ts_int)
    if skew > settings.SIGNATURE_MAX_SKEW_SECONDS:
        raise SignatureError("timestamp outside window")

    expected = sign(method=method, path=path, timestamp=ts_int, nonce=nonce, body=body)
    # constant-time compare over hex strings
    if not hmac.compare_digest(expected, sig):
        # Do NOT log the caller's signature — treat as untrusted input.
        logger.warning("signature mismatch method=%s path=%s", method.upper(), path)
        raise SignatureError("bad signature")

    # Replay protection: claim the nonce for 2x the skew window so an
    # attacker cannot re-play right at the boundary.
    ttl = settings.SIGNATURE_MAX_SKEW_SECONDS * 2
    key = f"sig:nonce:{ts_int}:{nonce}"
    claimed = await nonce_store.claim(key, ttl)
    if not claimed:
        raise SignatureError("nonce replay")
