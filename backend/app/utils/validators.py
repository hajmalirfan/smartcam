import re

from app.utils.exceptions import api_error

FULL_NAME_MAX_LENGTH = 120
PASSWORD_MIN_LENGTH = 8
PASSWORD_MAX_LENGTH = 128

_HAS_LETTER = re.compile(r"[A-Za-z]")
_HAS_NUMBER = re.compile(r"\d")


def normalize_email(email: str) -> str:
    """Emails are stored and compared in lowercase, trimmed form."""
    return email.strip().lower()


def normalize_full_name(full_name: str | None) -> str | None:
    if full_name is None:
        return None
    cleaned = " ".join(full_name.split())
    return cleaned or None


def validate_full_name(full_name: str | None) -> None:
    if full_name and len(full_name) > FULL_NAME_MAX_LENGTH:
        raise api_error(
            422,
            "INVALID_FULL_NAME",
            f"Full name must be {FULL_NAME_MAX_LENGTH} characters or fewer.",
        )


def validate_password_strength(password: str) -> None:
    if len(password) < PASSWORD_MIN_LENGTH:
        raise api_error(
            422,
            "WEAK_PASSWORD",
            f"Password must be at least {PASSWORD_MIN_LENGTH} characters long.",
        )
    if len(password) > PASSWORD_MAX_LENGTH:
        raise api_error(
            422,
            "WEAK_PASSWORD",
            f"Password must be {PASSWORD_MAX_LENGTH} characters or fewer.",
        )
    if not _HAS_LETTER.search(password) or not _HAS_NUMBER.search(password):
        raise api_error(
            422,
            "WEAK_PASSWORD",
            "Password must include at least one letter and one number.",
        )
