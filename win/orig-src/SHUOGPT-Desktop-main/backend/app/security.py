"""HMAC signature verification with nonce replay protection.

Contract expected by tests:
    verify_signature_and_nonce(signature, payload, secret, nonce, timestamp) -> bool

Signing input:
    f"{nonce}:{timestamp}:".encode() + payload

Returns True only when:
  - HMAC-SHA256 matches (constant-time compare)
  - timestamp is within MAX_AGE_SECONDS of now
  - nonce has not been seen before (in-memory set + threading.Lock)

The in-memory nonce store (`_seen_nonces`) is intentional: a single-process
FastAPI deployment can rely on it without a Redis dependency. Guarded by
`_nonce_lock` so concurrent requests can't both claim the same nonce.
"""

from __future__ import annotations

import hashlib
import hmac
import threading
import time
from typing import Set

MAX_AGE_SECONDS = 300  # 5-minute window

_seen_nonces: Set[str] = set()
_nonce_lock = threading.Lock()


def _expected_signature(secret: str, payload: bytes, nonce: str, timestamp: int) -> str:
    message = f"{nonce}:{timestamp}:".encode() + payload
    return hmac.new(secret.encode(), message, hashlib.sha256).hexdigest()


def verify_signature_and_nonce(
    signature: str,
    payload: bytes,
    secret: str,
    nonce: str,
    timestamp: int,
    *,
    now: float | None = None,
    max_age: int = MAX_AGE_SECONDS,
) -> bool:
    """Return True iff signature is valid, fresh, and nonce is unused."""
    if not isinstance(signature, str) or not signature:
        return False
    if not isinstance(nonce, str) or not nonce:
        return False

    try:
        ts = int(timestamp)
    except (TypeError, ValueError):
        return False

    current = now if now is not None else time.time()
    if abs(current - ts) > max_age:
        return False

    expected = _expected_signature(secret, payload, nonce, ts)
    if not hmac.compare_digest(expected, signature):
        return False

    # Claim the nonce atomically. If it's already been claimed, reject.
    with _nonce_lock:
        if nonce in _seen_nonces:
            return False
        _seen_nonces.add(nonce)

    return True


def reset_nonce_store() -> None:
    """Test helper — clears the in-memory nonce set."""
    with _nonce_lock:
        _seen_nonces.clear()
