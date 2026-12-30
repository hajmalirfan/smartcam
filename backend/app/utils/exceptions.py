from fastapi import HTTPException


class InvalidTokenError(Exception):
    """Raised when a JWT is malformed, expired, revoked, or of the wrong type."""


def api_error(
    status_code: int,
    code: str,
    message: str,
    headers: dict[str, str] | None = None,
) -> HTTPException:
    """Build an HTTPException whose detail is a structured {code, message} object.

    The frontend's api.js normalises this shape, so the UI can show a friendly
    message and react to machine-readable error codes.
    """
    return HTTPException(
        status_code=status_code,
        detail={"code": code, "message": message},
        headers=headers,
    )
