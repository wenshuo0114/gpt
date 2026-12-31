"""Ensure `app` package resolves when running pytest from repo root.

Users typically run:
    set PYTHONPATH=<repo>
    python -m pytest backend/tests/test_security.py

`app/` lives under `backend/`, so we prepend `backend/` to sys.path here so
the tests import `app.security` / `app.config` regardless of the working
directory or PYTHONPATH layout.
"""

import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

# Reset in-memory nonce store between test runs so replay tests are isolated.
import pytest

from app.security import reset_nonce_store


@pytest.fixture(autouse=True)
def _clear_nonces():
    reset_nonce_store()
    yield
    reset_nonce_store()
