"""Production-safe FastAPI entrypoint used by the Docker image."""

from __future__ import annotations

import os
from contextlib import asynccontextmanager
from typing import Any

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.trustedhost import TrustedHostMiddleware
from fastapi.responses import JSONResponse

from .app.config import ENVIRONMENT, validate_runtime_security


def _csv_env(name: str, fallback: str) -> list[str]:
    return [value.strip() for value in os.getenv(name, fallback).split(",") if value.strip()]


def _cors_origins() -> list[str]:
    fallback = (
        "http://127.0.0.1:8081,http://localhost:8081"
        if ENVIRONMENT != "production"
        else "https://ai.shuogpt.com,https://www.shuogpt.com,"
        "https://studio.shuogpt.com,https://admin.shuogpt.com"
    )
    origins = _csv_env("CORS_ALLOWED_ORIGINS", fallback)
    if "*" in origins:
        raise RuntimeError("CORS_ALLOWED_ORIGINS must list explicit origins")
    return origins


@asynccontextmanager
async def lifespan(_: FastAPI):
    validate_runtime_security()
    yield


app = FastAPI(
    title="SHUOGPT API",
    version="0.1.0",
    docs_url=None if ENVIRONMENT == "production" else "/docs",
    redoc_url=None,
    lifespan=lifespan,
)
app.add_middleware(
    TrustedHostMiddleware,
    allowed_hosts=_csv_env(
        "ALLOWED_HOSTS",
        "localhost,127.0.0.1,api.shuogpt.com"
        if ENVIRONMENT != "production"
        else "api.shuogpt.com",
    ),
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=_cors_origins(),
    allow_credentials=True,
    allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=[
        "Authorization",
        "Content-Type",
        "Accept",
        "Accept-Language",
        "X-Request-ID",
    ],
)


@app.get("/health", tags=["system"])
async def health() -> dict[str, str]:
    return {"status": "ok", "service": "shuogpt-api", "environment": ENVIRONMENT}


@app.get("/")
async def root() -> dict[str, str]:
    return {"service": "shuogpt-api", "health": "/health"}


@app.api_route("/{path:path}", methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"])
async def not_implemented(path: str, request: Request) -> JSONResponse:
    """Fail closed until the complete VPS routes are mounted."""
    body: Any = None
    if request.method in ("POST", "PUT", "PATCH"):
        try:
            body = await request.json()
        except Exception:
            body = None
    return JSONResponse(
        status_code=501,
        content={
            "error": "not_implemented",
            "path": f"/{path}",
            "method": request.method,
            "received_json": isinstance(body, dict),
        },
    )
