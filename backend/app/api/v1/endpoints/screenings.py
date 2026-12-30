from datetime import datetime, timezone
from pathlib import Path

from fastapi import APIRouter, Depends, File, Form, Query, UploadFile, status
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import FileResponse, Response
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload, selectinload

from app.ai import decision_engine
from app.core.config import get_settings
from app.core.dependencies import get_current_user, require_roles
from app.database.connection import get_db
from app.models.screening import Screening
from app.models.user import User, UserRole
from app.schemas.screening import (
    ReviewQueueItemResponse,
    ReviewRequest,
    ScreeningResponse,
)
from app.services.image_service import (
    MAX_UPLOAD_BYTES,
    UploadInfo,
    check_extension,
    image_file_path,
    normalize_source,
    original_filename,
    save_eye_image,
    validate_content,
)
from app.services.report_pdf import build_screening_report_pdf
from app.services.screening_service import (
    load_screening,
    run_screening,
    save_screening,
    serialize_screening,
)
from app.utils.exceptions import api_error

router = APIRouter(prefix="/screenings", tags=["Screenings"])

# ---------------------------------------------------------------------------
# Human-review queue (admin / reviewer). Declared before /{screening_id}.
# ---------------------------------------------------------------------------


@router.get(
    "/review-queue",
    response_model=list[ReviewQueueItemResponse],
    summary="List HUMAN REVIEW screenings waiting for a reviewer",
)
def list_review_queue(
    current_user: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> list[ReviewQueueItemResponse]:
    stmt = (
        select(Screening)
        .where(Screening.review_status == "pending")
        .options(
            joinedload(Screening.image),
            joinedload(Screening.report),
            selectinload(Screening.predictions),
        )
        .order_by(Screening.created_at.asc(), Screening.id.asc())
    )
    items: list[ReviewQueueItemResponse] = []
    for screening in db.scalars(stmt).unique().all():
        patient = db.get(User, screening.user_id)
        base = serialize_screening(screening)
        items.append(
            ReviewQueueItemResponse(
                **base.model_dump(),
                patient_name=patient.full_name if patient else None,
                patient_email=patient.email if patient else "",
            )
        )
    return items


# ---------------------------------------------------------------------------
# Patient endpoints
# ---------------------------------------------------------------------------


async def _create_screening(
    *,
    file: UploadFile,
    source: str,
    current_user: User,
    db: Session,
) -> ScreeningResponse:
    """Validate + store the upload, run the pipeline and persist the result."""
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

    # Stages 2-4 are CPU bound: run them in the threadpool so the event loop
    # stays responsive. Decode errors raise a 422 before anything is stored.
    outcome = await run_in_threadpool(run_screening, content, kind)

    image, stored_path = await run_in_threadpool(
        lambda: save_eye_image(
            db,
            user_id=current_user.id,
            info=info,
            content=content,
            source=normalize_source(source),
        )
    )

    try:
        screening, _ = await run_in_threadpool(
            lambda: save_screening(db, user=current_user, image=image, outcome=outcome)
        )
    except Exception:
        db.rollback()
        try:
            db.delete(image)
            db.commit()
        except Exception:
            db.rollback()
        Path(stored_path).unlink(missing_ok=True)
        raise

    loaded = load_screening(db, screening.id)
    if loaded is None:  # pragma: no cover - defensive
        raise api_error(500, "SCREENING_NOT_SAVED", "The screening result could not be saved.")
    return serialize_screening(loaded)


@router.post(
    "",
    response_model=ScreeningResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Upload an eye image and run the 4-stage screening pipeline",
)
async def create_screening(
    file: UploadFile = File(...),
    source: str = Form(default="upload"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ScreeningResponse:
    return await _create_screening(file=file, source=source, current_user=current_user, db=db)


@router.post(
    "/analyze",
    response_model=ScreeningResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Analyze an eye image (alias of POST /screenings)",
)
async def analyze_screening(
    file: UploadFile = File(...),
    source: str = Form(default="upload"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ScreeningResponse:
    """Camera / upload entry point: quality check -> AI model -> decision -> saved result."""
    return await _create_screening(file=file, source=source, current_user=current_user, db=db)


@router.get(
    "",
    response_model=list[ScreeningResponse],
    summary="List the signed-in patient's screenings (newest first)",
)
def list_screenings(
    limit: int = Query(default=20, ge=1, le=100),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[ScreeningResponse]:
    stmt = (
        select(Screening)
        .where(Screening.user_id == current_user.id)
        .options(
            joinedload(Screening.image),
            joinedload(Screening.report),
            selectinload(Screening.predictions),
        )
        .order_by(Screening.created_at.desc(), Screening.id.desc())
        .limit(limit)
    )
    return [serialize_screening(screening) for screening in db.scalars(stmt).unique().all()]


@router.get(
    "/{screening_id}",
    response_model=ScreeningResponse,
    summary="Get one of the signed-in patient's screenings",
)
def get_screening(
    screening_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ScreeningResponse:
    screening = load_screening(db, screening_id)
    if screening is None or screening.user_id != current_user.id:
        raise api_error(404, "SCREENING_NOT_FOUND", "Screening not found.")
    return serialize_screening(screening)


@router.get(
    "/{screening_id}/image",
    summary="Stream the eye image stored with one of the patient's screenings",
    response_model=None,
    response_class=FileResponse,
)
def get_screening_image(
    screening_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> FileResponse:
    screening = load_screening(db, screening_id)
    if screening is None or screening.user_id != current_user.id:
        raise api_error(404, "SCREENING_NOT_FOUND", "Screening not found.")

    image = screening.image
    path = image_file_path(image) if image is not None else None
    if image is None or path is None or not path.is_file():
        raise api_error(404, "IMAGE_NOT_FOUND", "The image for this screening is no longer available.")
    return FileResponse(path, media_type=image.content_type)


@router.get(
    "/{screening_id}/report.pdf",
    summary="Download the screening report as a PDF built from the stored analysis",
    response_model=None,
    response_class=Response,
)
def download_screening_report(
    screening_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Response:
    """Generate the PDF report from the saved quality checks, classification and decision."""
    screening = load_screening(db, screening_id)
    if screening is None or screening.user_id != current_user.id:
        raise api_error(404, "SCREENING_NOT_FOUND", "Screening not found.")

    image_path = None
    if screening.image is not None:
        candidate = image_file_path(screening.image)
        if candidate.is_file():
            image_path = candidate

    patient = db.get(User, screening.user_id)
    pdf_bytes = build_screening_report_pdf(screening, patient, image_path=image_path)
    filename = f"SmartEye-Screening-Report-{screening.id}.pdf"
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "Cache-Control": "no-store",
        },
    )


# ---------------------------------------------------------------------------
# Reviewer endpoint: finalise a HUMAN REVIEW result
# ---------------------------------------------------------------------------


@router.post(
    "/{screening_id}/review",
    response_model=ScreeningResponse,
    summary="Reviewer decision for a screening in the HUMAN REVIEW queue",
)
def review_screening(
    screening_id: int,
    payload: ReviewRequest,
    current_user: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> ScreeningResponse:
    screening = load_screening(db, screening_id)
    if screening is None:
        raise api_error(404, "SCREENING_NOT_FOUND", "Screening not found.")
    if screening.review_status != "pending":
        raise api_error(409, "NOT_PENDING_REVIEW", "This screening is not awaiting review.")

    note = (payload.note or "").strip() or None
    reviewer_name = current_user.full_name or current_user.email

    screening.review_status = "completed"
    screening.reviewed_by = current_user.id
    screening.reviewed_at = datetime.now(timezone.utc)
    screening.review_note = note

    if payload.decision == "accept":
        screening.decision = "accept"
        plan = decision_engine.build_reviewer_accept_report(
            screening.predicted_class,
            screening.confidence,
            reviewer=reviewer_name,
            note=note,
        )
        screening.recommendation = plan.recommendation

        report = screening.report
        if report is None:
            from app.models.report import Report

            report = Report(
                user_id=screening.user_id,
                title=plan.title,
                risk_level=plan.risk_level,
                summary=plan.summary,
                recommendation=plan.recommendation,
            )
            db.add(report)
            db.flush()
            screening.report_id = report.id
        else:
            report.title = plan.title
            report.risk_level = plan.risk_level
            report.summary = plan.summary
            report.recommendation = plan.recommendation
    else:
        screening.decision = "reject"
        reasons = list(screening.reasons or [])
        reasons.append(
            "A specialist reviewer could not confirm a reliable result for this image"
            + (f": {note}" if note else ".")
        )
        screening.reasons = reasons
        screening.recommendation = (
            "Please retake the photo following the capture guide, or consult an eye care professional "
            "if you have any concerns."
        )
        report = screening.report
        if report is not None:
            screening.report_id = None
            db.flush()
            db.delete(report)

    db.commit()
    db.expire_all()

    loaded = load_screening(db, screening_id)
    if loaded is None:  # pragma: no cover - defensive
        raise api_error(404, "SCREENING_NOT_FOUND", "Screening not found.")
    return serialize_screening(loaded)
