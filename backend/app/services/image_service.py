"""Validation and storage helpers for patient eye uploads (JPG, PNG, PDF).

Shared by the simple ``POST /images/upload`` endpoint and the full screening
endpoint ``POST /screenings`` so both apply exactly the same rules.
"""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
from uuid import uuid4

from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models.eye_image import EyeImage
from app.utils.exceptions import api_error

# Only JPG, PNG and PDF files are accepted.
ALLOWED_TYPES: dict[str, tuple[str, str]] = {
    ".jpg": ("image/jpeg", "jpeg"),
    ".jpeg": ("image/jpeg", "jpeg"),
    ".png": ("image/png", "png"),
    ".pdf": ("application/pdf", "pdf"),
}
MAX_UPLOAD_BYTES = 10 * 1024 * 1024  # 10 MB
# Configurable via UPLOAD_DIR (defaults to backend/uploads).
UPLOAD_ROOT = Path(get_settings().upload_dir)


@dataclass(frozen=True)
class UploadInfo:
    original_name: str
    extension: str
    content_type: str
    kind: str  # jpeg | png | pdf


def normalize_source(source: str | None) -> str:
    value = (source or "").strip().lower()
    return value if value in {"camera", "upload"} else "upload"


def matches_signature(content: bytes, kind: str) -> bool:
    if kind == "jpeg":
        return content.startswith(b"\xff\xd8\xff")
    if kind == "png":
        return content.startswith(b"\x89PNG\r\n\x1a\n")
    if kind == "pdf":
        return content.startswith(b"%PDF")
    return False


def original_filename(filename: str | None) -> str:
    return Path(filename or "image").name[:255]


def check_extension(original_name: str) -> tuple[str, str, str]:
    """Return (extension, content_type, kind) or raise 415 for unsupported files."""
    extension = Path(original_name).suffix.lower()
    if extension not in ALLOWED_TYPES:
        raise api_error(415, "UNSUPPORTED_FILE_TYPE", "Only JPG, PNG or PDF files are allowed.")
    content_type, kind = ALLOWED_TYPES[extension]
    return extension, content_type, kind


def validate_content(content: bytes, kind: str) -> None:
    """Validate size and magic bytes; raises 422 / 413 / 415."""
    if not content:
        raise api_error(422, "EMPTY_FILE", "The selected file is empty.")
    if len(content) > MAX_UPLOAD_BYTES:
        raise api_error(413, "FILE_TOO_LARGE", "File is too large. Maximum size is 10 MB.")
    if not matches_signature(content, kind):
        raise api_error(415, "UNSUPPORTED_FILE_TYPE", "Only JPG, PNG or PDF files are allowed.")


def save_eye_image(
    db: Session,
    *,
    user_id: int,
    info: UploadInfo,
    content: bytes,
    source: str,
) -> tuple[EyeImage, Path]:
    """Write the file to ``backend/uploads/<user_id>/`` and insert its metadata row."""
    user_dir = UPLOAD_ROOT / str(user_id)
    user_dir.mkdir(parents=True, exist_ok=True)
    stored_name = f"{uuid4().hex}{info.extension}"
    destination = user_dir / stored_name
    destination.write_bytes(content)

    image = EyeImage(
        user_id=user_id,
        original_filename=info.original_name,
        stored_filename=stored_name,
        content_type=info.content_type,
        file_size=len(content),
        source=normalize_source(source),
    )

    try:
        db.add(image)
        db.commit()
        db.refresh(image)
    except Exception:
        db.rollback()
        destination.unlink(missing_ok=True)
        raise

    return image, destination


def image_file_path(image: EyeImage) -> Path:
    return UPLOAD_ROOT / str(image.user_id) / image.stored_filename
