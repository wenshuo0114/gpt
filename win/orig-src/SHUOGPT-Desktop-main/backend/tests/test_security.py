import time
import hashlib
import hmac
import pytest
from app.security import verify_signature_and_nonce, _seen_nonces, _nonce_lock
from app.config import validate_runtime_security

def test_nonce_replay_protection():
    secret = "my-secret-key-1234"
    payload = b"test-payload"
    nonce = "nonce-123"
    timestamp = int(time.time())

    signature = hmac.new(
        secret.encode(),
        f"{nonce}:{timestamp}:".encode() + payload,
        hashlib.sha256
    ).hexdigest()

    assert verify_signature_and_nonce(signature, payload, secret, nonce, timestamp) is True
    assert verify_signature_and_nonce(signature, payload, secret, nonce, timestamp) is False

def test_signature_validation():
    secret = "my-secret-key-1234"
    payload = b"test-payload"
    nonce = "nonce-456"
    timestamp = int(time.time())

    signature = "invalid-signature"

    assert verify_signature_and_nonce(signature, payload, secret, nonce, timestamp) is False

def test_timestamp_expiration():
    secret = "my-secret-key-1234"
    payload = b"test-payload"
    nonce = "nonce-789"
    timestamp = int(time.time()) - 400

    signature = hmac.new(
        secret.encode(),
        f"{nonce}:{timestamp}:".encode() + payload,
        hashlib.sha256
    ).hexdigest()

    assert verify_signature_and_nonce(signature, payload, secret, nonce, timestamp) is False

def test_production_secret_key_validation(monkeypatch):
    monkeypatch.setattr("app.config.ENVIRONMENT", "production")
    monkeypatch.setattr("app.config.JWT_SECRET", "change-this-demo-secret-123")

    with pytest.raises(RuntimeError, match="Production requires a random JWT_SECRET"):
        validate_runtime_security()
