from pathlib import Path

from fastapi import APIRouter, Depends, File, Form, UploadFile, status
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_user
from app.database.connection import get_db
from app.models.eye_image import EyeImage
from app.models.user import User
from app.schemas.image import EyeImageResponse
from app.services.image_service import (
    MAX_UPLOAD_BYTES,
    UploadInfo,
    check_extension,
    normalize_source,
    original_filename,
    save_eye_image,
    validate_content,
)

router = APIRouter(prefix="/images", tags=["Images"])


@router.post(
    "/upload",
    response_model=EyeImageResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Upload an eye image (JPG, PNG or PDF)",
)
async def upload_eye_image(
    file: UploadFile = File(...),
    source: str = Form(default="upload"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> EyeImage:
    """Store the uploaded eye image without running the AI pipeline.

    The patient portal uses ``POST /screenings`` which stores the image and
    runs the full screening pipeline in one step.
    """
    name = original_filename(file.filename)
    extension, content_type, kind = check_extension(name)

    content = await file.read(MAX_UPLOAD_BYTES + 1)
    validate_content(content, kind)

    info = UploadInfo(
        original_name=name,
        extension=extension,
        content_type=content_type,
        kind=kind,
    )
    image, _ = save_eye_image(
        db,
        user_id=current_user.id,
        info=info,
        content=content,
        source=normalize_source(source),
    )
    return image
