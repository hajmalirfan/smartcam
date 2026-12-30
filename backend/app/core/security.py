import time
from datetime import datetime, timedelta, timezone
from threading import Lock
from typing import Any
from uuid import uuid4

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError

from app.core.config import get_settings
from app.utils.exceptions import InvalidTokenError

settings = get_settings()

# Argon2id with the library's recommended parameters.
_password_hasher = PasswordHasher()

# A pre-computed hash used to equalise response time when an email does not exist,
# so attackers cannot discover registered emails through timing differences.
DUMMY_PASSWORD_HASH = _password_hasher.hash("smarteye-timing-equaliser")


def hash_password(password: str) -> str:
    return _password_hasher.hash(password)


def verify_password(password: str, password_hash: str) -> bool:
    try:
        _password_hasher.verify(password_hash, password)
        return True
    except (VerifyMismatchError, VerificationError, InvalidHashError):
        return False


def password_needs_rehash(password_hash: str) -> bool:
    try:
        return _password_hasher.check_needs_rehash(password_hash)
    except InvalidHashError:
        return False


def _create_token(user_id: int, role: str, token_type: str, expires_delta: timedelta) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": str(user_id),
        "role": role,
        "type": token_type,
        "jti": uuid4().hex,
        "iat": now,
        "exp": now + expires_delta,
    }
    return jwt.encode(payload, settings.jwt_secret_key, algorithm=settings.jwt_algorithm)


def create_access_token(user_id: int, role: str) -> str:
    return _create_token(
        user_id,
        role,
        "access",
        timedelta(minutes=settings.access_token_expire_minutes),
    )


def create_refresh_token(user_id: int, role: str) -> str:
    return _create_token(
        user_id,
        role,
        "refresh",
        timedelta(days=settings.refresh_token_expire_days),
    )


def decode_token(token: str, expected_type: str) -> dict[str, Any]:
    """Decode and validate a JWT, raising InvalidTokenError on any problem."""
    try:
        payload = jwt.decode(
            token,
            settings.jwt_secret_key,
            algorithms=[settings.jwt_algorithm],
            options={"require": ["exp", "iat", "sub", "type", "jti"]},
        )
    except jwt.ExpiredSignatureError as exc:
        raise InvalidTokenError("expired") from exc
    except jwt.InvalidTokenError as exc:
        raise InvalidTokenError("invalid") from exc

    if payload.get("type") != expected_type:
        raise InvalidTokenError("invalid")

    return payload


# ---------------------------------------------------------------------------
# Revocation list (rotated refresh tokens and logged-out tokens).
# Kept in memory so it works without Redis; a multi-worker deployment should
# move this to a shared store such as Redis or a database table.
# ---------------------------------------------------------------------------

_revoked_tokens: dict[str, float] = {}
_revoked_lock = Lock()


def _purge_expired(now: float) -> None:
    for jti, expires_at in list(_revoked_tokens.items()):
        if expires_at <= now:
            _revoked_tokens.pop(jti, None)


def revoke_token(jti: str, expires_at: float) -> None:
    now = time.time()
    with _revoked_lock:
        _purge_expired(now)
        _revoked_tokens[jti] = float(expires_at)


def is_token_revoked(jti: str) -> bool:
    now = time.time()
    with _revoked_lock:
        expires_at = _revoked_tokens.get(jti)
        if expires_at is None:
            return False
        if expires_at <= now:
            _revoked_tokens.pop(jti, None)
            return False
        return True
