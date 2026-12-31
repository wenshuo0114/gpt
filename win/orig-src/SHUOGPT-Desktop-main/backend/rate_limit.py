"""Redis-backed rate limiting + nonce store.

Uses a fixed-window counter per (identity, bucket) with atomic INCR/EXPIRE.
Redis is the correct primitive here — asyncpg counters serialize on the
same table row and will saturate the connection pool under any real load.

Public surface:
    RateLimiter(redis).check(identity, bucket, limit, window_seconds)
        -> RateLimitDecision  (allowed, remaining, retry_after)
    RedisNonceStore(redis)   -> NonceStore protocol impl

Both accept an `aioredis.Redis` / `redis.asyncio.Redis` client — anything
with async `incr`, `expire`, `ttl`, `set(..., nx=True, ex=...)`.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Protocol

from .settings import get_settings


class _AsyncRedis(Protocol):
    async def incr(self, key: str) -> int: ...
    async def expire(self, key: str, seconds: int) -> bool: ...
    async def ttl(self, key: str) -> int: ...
    async def set(self, key: str, value: str, *, nx: bool = ..., ex: int = ...) -> bool | None: ...


@dataclass(frozen=True)
class RateLimitDecision:
    allowed: bool
    limit: int
    remaining: int
    retry_after: int  # seconds until the window resets; >=1 when denied


class RateLimiter:
    """Fixed-window counter. Trades a small burst edge case for O(1) ops."""

    def __init__(self, redis: _AsyncRedis) -> None:
        self._redis = redis
        self._ns = get_settings().REDIS_NAMESPACE

    async def check(
        self,
        *,
        identity: str,
        bucket: str,
        limit: int,
        window_seconds: int,
    ) -> RateLimitDecision:
        if limit <= 0 or window_seconds <= 0:
            raise ValueError("limit and window_seconds must be positive")

        key = f"{self._ns}:rl:{bucket}:{identity}"
        count = await self._redis.incr(key)
        if count == 1:
            # First hit in a fresh window — pin the TTL so we don't leak keys.
            await self._redis.expire(key, window_seconds)
            ttl = window_seconds
        else:
            ttl = await self._redis.ttl(key)
            if ttl < 0:
                # Redis returned -1 (no TTL) or -2 (missing after INCR race).
                # Repin defensively; the counter still applies for this window.
                await self._redis.expire(key, window_seconds)
                ttl = window_seconds

        if count > limit:
            return RateLimitDecision(
                allowed=False,
                limit=limit,
                remaining=0,
                retry_after=max(1, ttl),
            )
        return RateLimitDecision(
            allowed=True,
            limit=limit,
            remaining=max(0, limit - count),
            retry_after=0,
        )


def rate_limit_headers(decision: RateLimitDecision) -> dict[str, str]:
    """Standard headers to attach on both allowed and denied responses."""
    headers = {
        "X-RateLimit-Limit": str(decision.limit),
        "X-RateLimit-Remaining": str(decision.remaining),
    }
    if not decision.allowed:
        headers["Retry-After"] = str(decision.retry_after)
    return headers


class RedisNonceStore:
    """SETNX + EX to claim a nonce atomically; True means first-seen."""

    def __init__(self, redis: _AsyncRedis) -> None:
        self._redis = redis
        self._ns = get_settings().REDIS_NAMESPACE

    async def claim(self, key: str, ttl_seconds: int) -> bool:
        full = f"{self._ns}:{key}"
        result = await self._redis.set(full, "1", nx=True, ex=ttl_seconds)
        return bool(result)


# --- FastAPI glue -----------------------------------------------------------
#
# Example wiring inside a route:
#
#     from fastapi import Depends, HTTPException, Request
#
#     async def enforce_login_rate_limit(request: Request):
#         decision = await limiter.check(
#             identity=request.client.host,
#             bucket="login",
#             limit=get_settings().RATE_LIMIT_LOGIN_PER_MINUTE,
#             window_seconds=60,
#         )
#         if not decision.allowed:
#             raise HTTPException(
#                 status_code=429,
#                 detail={
#                     "error": "rate_limited",
#                     "retry_after_seconds": decision.retry_after,
#                     "hint": "Slow down and retry after the suggested window.",
#                 },
#                 headers=rate_limit_headers(decision),
#             )
#         # attach headers for the success path too
#         request.state.rate_limit_headers = rate_limit_headers(decision)
