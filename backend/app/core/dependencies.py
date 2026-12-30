from collections.abc import Callable

from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.core.security import decode_token, is_token_revoked
from app.database.connection import get_db
from app.models.user import User, UserRole
from app.utils.exceptions import InvalidTokenError, api_error

# auto_error=False so we can return the same structured error shape as the rest of the API.
bearer_scheme = HTTPBearer(auto_error=False, description="JWT access token")


def _unauthorized() -> HTTPException:
    return api_error(
        401,
        "INVALID_TOKEN",
        "Your session has expired or is invalid. Please sign in again.",
        headers={"WWW-Authenticate": "Bearer"},
    )


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    """Resolve the authenticated user from the access token on every request.

    The role and active status are read from the database rather than trusted
    from the token, so deactivating an account or changing a role takes effect
    immediately.
    """
    if credentials is None or not credentials.credentials:
        raise _unauthorized()

    try:
        payload = decode_token(credentials.credentials, expected_type="access")
    except InvalidTokenError as exc:
        raise _unauthorized() from exc

    if is_token_revoked(payload["jti"]):
        raise _unauthorized()

    try:
        user_id = int(payload["sub"])
    except (TypeError, ValueError) as exc:
        raise _unauthorized() from exc

    user = db.get(User, user_id)
    if user is None:
        raise _unauthorized()

    if not user.is_active:
        raise api_error(403, "ACCOUNT_DISABLED", "Your account is currently inactive.")

    return user


def require_roles(*roles: str | UserRole) -> Callable[..., User]:
    """Dependency factory for endpoints restricted to specific roles."""
    allowed = {role.value if isinstance(role, UserRole) else role for role in roles}

    def dependency(current_user: User = Depends(get_current_user)) -> User:
        if current_user.role not in allowed:
            raise api_error(403, "FORBIDDEN", "You do not have permission to access this resource.")
        return current_user

    return dependency
