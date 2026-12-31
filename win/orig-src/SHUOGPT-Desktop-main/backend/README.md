# SHUOGPT Core — backend hardening drop-in

These three files replace the ad-hoc `security.py` / `rate_limit.py`
that lived in the FastAPI service at `api.shuogpt.com`. They target the
issues in the previous revision:

| Problem in old code                                             | Fix here                                                    |
| --------------------------------------------------------------- | ----------------------------------------------------------- |
| `SECRET_KEY = "…" or os.getenv(…)` — hardcoded fallback         | `settings.py` requires it from env, fail-fast on boot       |
| `verify_signature` mutated the request dict with `.pop`         | Canonical string built from method/path/ts/nonce/body-hash  |
| No replay protection                                            | Mandatory `X-Nonce`, claimed in Redis for 2× the skew window|
| Rate limiting via asyncpg — saturates the pool                  | Redis `INCR` + `EXPIRE`, O(1) per request                   |
| 429 with no client guidance                                     | `Retry-After` + `X-RateLimit-*` headers, structured detail  |
| String compare on HMAC (timing attack)                          | `hmac.compare_digest`                                       |

## Install

```bash
pip install "pydantic>=2.6" "pydantic-settings>=2.2" "redis>=5.0"
```

## Wire-up (FastAPI)

```python
# main.py
from fastapi import FastAPI, Request, HTTPException
from redis.asyncio import from_url

from backend.settings import get_settings
from backend.security import verify_signature, SignatureError
from backend.rate_limit import RateLimiter, RedisNonceStore, rate_limit_headers

settings = get_settings()             # fails fast if env is missing
redis    = from_url(settings.REDIS_URL, decode_responses=True)
limiter  = RateLimiter(redis)
nonces   = RedisNonceStore(redis)

app = FastAPI()

@app.middleware("http")
async def sign_and_limit(request: Request, call_next):
    # 1. Signature (skip only for explicitly public routes)
    if request.url.path.startswith("/v1/"):
        body = await request.body()
        try:
            await verify_signature(
                method=request.method,
                path=request.url.path,
                headers=dict(request.headers),
                body=body,
                nonce_store=nonces,
            )
        except SignatureError as e:
            raise HTTPException(status_code=e.http_status, detail=str(e))

    # 2. Rate limit by IP (or user id after auth)
    decision = await limiter.check(
        identity=request.client.host,
        bucket="default",
        limit=settings.RATE_LIMIT_DEFAULT_PER_MINUTE,
        window_seconds=60,
    )
    headers = rate_limit_headers(decision)
    if not decision.allowed:
        raise HTTPException(
            status_code=429,
            detail={"error": "rate_limited",
                    "retry_after_seconds": decision.retry_after},
            headers=headers,
        )

    response = await call_next(request)
    for k, v in headers.items():
        response.headers[k] = v
    return response
```

## Client signing (reference)

```python
import secrets, time
from backend.security import sign

nonce = secrets.token_urlsafe(24)
ts    = int(time.time())
body  = b'{"q":"hello"}'
sig   = sign(method="POST", path="/v1/translate", timestamp=ts, nonce=nonce, body=body)
# send X-Signature: sig, X-Timestamp: ts, X-Nonce: nonce
```
