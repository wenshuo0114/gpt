FROM python:3.11-slim AS builder

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    PIP_NO_CACHE_DIR=1

WORKDIR /build
COPY backend/requirements.txt /build/requirements.txt
RUN pip install --upgrade pip setuptools wheel \
    && pip install --prefix=/install -r /build/requirements.txt

FROM python:3.11-slim

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    PORT=8085

WORKDIR /app
COPY --from=builder /install /usr/local
COPY backend/ /app/backend/

RUN addgroup --system shuogpt \
    && adduser --system --ingroup shuogpt --home /app shuogpt \
    && chown -R shuogpt:shuogpt /app

USER shuogpt
EXPOSE 8085

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD ["python", "-c", "import os,urllib.request; urllib.request.urlopen('http://127.0.0.1:'+os.getenv('PORT','8085')+'/health', timeout=3).read()"]

CMD ["sh", "-c", "python -m uvicorn backend.main:app --host 0.0.0.0 --port ${PORT:-8085}"]
