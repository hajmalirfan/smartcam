import time
from collections import defaultdict, deque
from threading import Lock

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.security import (
    DUMMY_PASSWORD_HASH,
    create_access_token,
    create_refresh_token,
    decode_token,
    hash_password,
    is_token_revoked,
    password_needs_rehash,
    revoke_token,
    verify_password,
)
from app.models.audit_log import AuditLog
from app.models.user import User, UserRole
from app.schemas.auth import LoginRequest, RegisterRequest
from app.utils.exceptions import InvalidTokenError, api_error
from app.utils.validators import (
    normalize_email,
    normalize_full_name,
    validate_full_name,
    validate_password_strength,
)

settings = get_settings()

INVALID_CREDENTIALS_MESSAGE = "Invalid email or password."
INACTIVE_ACCOUNT_MESSAGE = "Your account is currently inactive."
INVALID_TOKEN_MESSAGE = "Your session has expired. Please sign in again."
EMAIL_TAKEN_MESSAGE = "An account with this email already exists."


class LoginRateLimiter:
    """Sliding-window limiter for failed login attempts, keyed by IP + email.

    A single-process, in-memory implementation that is sufficient for local /
    single-worker deployments. Use Redis when running multiple workers.
    """

    def __init__(self, max_attempts: int, window_seconds: int) -> None:
        self.max_attempts = max_attempts
        self.window_seconds = window_seconds
        self._attempts: dict[str, deque[float]] = defaultdict(deque)
        self._lock = Lock()

    def _prune(self, queue: deque[float], now: float) -> None:
        cutoff = now - self.window_seconds
        while queue and queue[0] <= cutoff:
            queue.popleft()

    def retry_after(self, key: str) -> int:
        """Seconds until the caller may try again, or 0 when not limited."""
        now = time.monotonic()
        with self._lock:
            queue = self._attempts.get(key)
            if not queue:
                return 0
            self._prune(queue, now)
            if not queue:
                self._attempts.pop(key, None)
                return 0
            if len(queue) < self.max_attempts:
                return 0
            return max(1, int(queue[0] + self.window_seconds - now) + 1)

    def record_failure(self, key: str) -> None:
        now = time.monotonic()
        with self._lock:
            queue = self._attempts[key]
            self._prune(queue, now)
            queue.append(now)
            # Keep memory bounded if an attacker rotates IPs/emails.
            if len(self._attempts) > 10_000:
                stale = [
                    existing_key
                    for existing_key, existing_queue in self._attempts.items()
                    if not existing_queue or existing_queue[-1] <= now - self.window_seconds
                ]
                for existing_key in stale:
                    self._attempts.pop(existing_key, None)

    def reset(self, key: str) -> None:
        with self._lock:
            self._attempts.pop(key, None)


login_limiter = LoginRateLimiter(
    max_attempts=settings.login_max_attempts,
    window_seconds=settings.login_attempt_window_seconds,
)
# Limits mass account creation from a single IP (successful registrations only).
register_limiter = LoginRateLimiter(max_attempts=10, window_seconds=3600)


def _add_audit(db: Session, user_id: int | None, action: str, client_ip: str | None) -> None:
    db.add(AuditLog(user_id=user_id, action=action, ip_address=client_ip))


def _user_id_from_subject(subject: object) -> int | None:
    try:
        return int(subject)  # type: ignore[arg-type]
    except (TypeError, ValueError):
        return None


def _get_user_from_subject(db: Session, subject: object) -> User | None:
    user_id = _user_id_from_subject(subject)
    return db.get(User, user_id) if user_id is not None else None


def _token_payload(user: User) -> dict:
    access_token = create_access_token(user.id, user.role)
    refresh_token = create_refresh_token(user.id, user.role)
    return {
        "access_token": access_token,
        "refresh_token": refresh_token,
        "token_type": "bearer",
        "expires_in": settings.access_token_expire_minutes * 60,
        "user": user,
    }


def register_user(db: Session, payload: RegisterRequest, client_ip: str | None = None) -> User:
    """Create a patient account. The role is always assigned by the server."""
    email = normalize_email(payload.email)
    full_name = normalize_full_name(payload.full_name)

    register_key = f"register|{client_ip or 'unknown'}"
    retry_after = register_limiter.retry_after(register_key)
    if retry_after > 0:
        raise api_error(
            429,
            "TOO_MANY_ATTEMPTS",
            "Too many accounts were created from this network. Please try again later.",
            headers={"Retry-After": str(retry_after)},
        )

    validate_full_name(full_name)
    validate_password_strength(payload.password)

    existing_id = db.scalar(select(User.id).where(User.email == email))
    if existing_id is not None:
        raise api_error(409, "EMAIL_ALREADY_REGISTERED", EMAIL_TAKEN_MESSAGE)

    user = User(
        email=email,
        password_hash=hash_password(payload.password),
        full_name=full_name,
        role=UserRole.PATIENT.value,
        is_active=True,
    )
    db.add(user)

    try:
        db.flush()  # assigns user.id before writing the audit row
        _add_audit(db, user.id, "register", client_ip)
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        # Covers the race where two requests register the same email at once.
        raise api_error(409, "EMAIL_ALREADY_REGISTERED", EMAIL_TAKEN_MESSAGE) from exc

    db.refresh(user)
    register_limiter.record_failure(register_key)
    return user


def login_user(db: Session, payload: LoginRequest, client_ip: str | None = None) -> dict:
    email = normalize_email(payload.email)
    rate_key = f"{client_ip or 'unknown'}|{email}"

    retry_after = login_limiter.retry_after(rate_key)
    if retry_after > 0:
        raise api_error(
            429,
            "TOO_MANY_ATTEMPTS",
            "Too many login attempts. Please try again later.",
            headers={"Retry-After": str(retry_after)},
        )

    user = db.scalar(select(User).where(User.email == email))

    # Always run Argon2 verification so unknown emails take the same time as
    # wrong passwords and cannot be detected through timing.
    if user is None:
        verify_password(payload.password, DUMMY_PASSWORD_HASH)
        login_limiter.record_failure(rate_key)
        raise api_error(401, "INVALID_CREDENTIALS", INVALID_CREDENTIALS_MESSAGE)

    if not verify_password(payload.password, user.password_hash):
        login_limiter.record_failure(rate_key)
        raise api_error(401, "INVALID_CREDENTIALS", INVALID_CREDENTIALS_MESSAGE)

    if not user.is_active:
        raise api_error(403, "ACCOUNT_DISABLED", INACTIVE_ACCOUNT_MESSAGE)

    login_limiter.reset(rate_key)

    if password_needs_rehash(user.password_hash):
        user.password_hash = hash_password(payload.password)

    _add_audit(db, user.id, "login", client_ip)
    db.commit()
    db.refresh(user)

    return _token_payload(user)


def refresh_session(db: Session, refresh_token: str) -> dict:
    """Exchange a valid refresh token for a new token pair (refresh rotation)."""
    try:
        payload = decode_token(refresh_token, expected_type="refresh")
    except InvalidTokenError as exc:
        raise api_error(401, "INVALID_TOKEN", INVALID_TOKEN_MESSAGE) from exc

    if is_token_revoked(payload["jti"]):
        raise api_error(401, "INVALID_TOKEN", INVALID_TOKEN_MESSAGE)

    user = _get_user_from_subject(db, payload.get("sub"))
    if user is None:
        raise api_error(401, "INVALID_TOKEN", INVALID_TOKEN_MESSAGE)

    if not user.is_active:
        raise api_error(403, "ACCOUNT_DISABLED", INACTIVE_ACCOUNT_MESSAGE)

    # Rotate: the old refresh token can no longer be used.
    revoke_token(payload["jti"], payload["exp"])
    _add_audit(db, user.id, "token_refresh", None)
    db.commit()
    db.refresh(user)

    return _token_payload(user)


def logout_session(
    db: Session,
    refresh_token: str | None,
    access_token: str | None = None,
    client_ip: str | None = None,
) -> None:
    """Revoke the supplied refresh/access tokens so they cannot be reused."""
    user_id: int | None = None

    if refresh_token:
        try:
            payload = decode_token(refresh_token, expected_type="refresh")
            revoke_token(payload["jti"], payload["exp"])
            user_id = _user_id_from_subject(payload.get("sub"))
        except InvalidTokenError:
            pass

    if access_token:
        try:
            payload = decode_token(access_token, expected_type="access")
            revoke_token(payload["jti"], payload["exp"])
            user_id = user_id or _user_id_from_subject(payload.get("sub"))
        except InvalidTokenError:
            pass

    if user_id is not None:
        try:
            _add_audit(db, user_id, "logout", client_ip)
            db.commit()
        except Exception:
            db.rollback()
