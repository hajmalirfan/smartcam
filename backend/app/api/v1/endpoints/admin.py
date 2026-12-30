from fastapi import APIRouter, Depends, Query
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from app.core.dependencies import require_roles
from app.database.connection import get_db
from app.models.user import User, UserRole
from app.schemas.admin import (
    AdminOverviewResponse,
    AdminScreeningResponse,
    AdminUserResponse,
    UserStatusUpdateRequest,
)
from app.services import admin_service
from app.services.image_service import image_file_path
from app.services.screening_service import load_screening
from app.utils.exceptions import api_error

router = APIRouter(prefix="/admin", tags=["Administration"])

admin_required = require_roles(UserRole.ADMIN)


@router.get(
    "/overview",
    response_model=AdminOverviewResponse,
    summary="Dashboard counters, model activity and class distribution",
)
def get_overview(
    current_user: User = Depends(admin_required),
    db: Session = Depends(get_db),
) -> AdminOverviewResponse:
    return admin_service.get_overview(db)


@router.get(
    "/users",
    response_model=list[AdminUserResponse],
    summary="List patient and administrator accounts with screening counts",
)
def list_users(
    search: str | None = Query(default=None, max_length=120),
    limit: int = Query(default=100, ge=1, le=500),
    current_user: User = Depends(admin_required),
    db: Session = Depends(get_db),
) -> list[AdminUserResponse]:
    return admin_service.list_users(db, search=search, limit=limit)


@router.patch(
    "/users/{user_id}/status",
    response_model=AdminUserResponse,
    summary="Activate or deactivate a user account",
)
def update_user_status(
    user_id: int,
    payload: UserStatusUpdateRequest,
    current_user: User = Depends(admin_required),
    db: Session = Depends(get_db),
) -> AdminUserResponse:
    return admin_service.set_user_active(
        db, user_id=user_id, is_active=payload.is_active, actor=current_user
    )


@router.get(
    "/screenings",
    response_model=list[AdminScreeningResponse],
    summary="List screenings across all patients (newest first)",
)
def list_screenings(
    decision: str | None = Query(default=None, pattern="^(accept|review|reject)$"),
    search: str | None = Query(default=None, max_length=120),
    limit: int = Query(default=50, ge=1, le=200),
    current_user: User = Depends(admin_required),
    db: Session = Depends(get_db),
) -> list[AdminScreeningResponse]:
    return admin_service.list_screenings(
        db, decision=decision, search=search, limit=limit
    )


@router.get(
    "/screenings/{screening_id}/image",
    summary="Stream the eye image for any patient screening (admin only)",
    response_model=None,
    response_class=FileResponse,
)
def get_screening_image(
    screening_id: int,
    current_user: User = Depends(admin_required),
    db: Session = Depends(get_db),
) -> FileResponse:
    screening = load_screening(db, screening_id)
    if screening is None:
        raise api_error(404, "SCREENING_NOT_FOUND", "Screening not found.")

    image = screening.image
    path = image_file_path(image) if image is not None else None
    if image is None or path is None or not path.is_file():
        raise api_error(404, "IMAGE_NOT_FOUND", "The image for this screening is no longer available.")
    return FileResponse(path, media_type=image.content_type)
