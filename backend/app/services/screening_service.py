"""Orchestration of the four-stage SmartEye screening pipeline.

    Stage 1  capture / upload      -> EyeImage (stored by image_service)
    Stage 2  image quality check   -> app.ai.quality_check
    Stage 3  AI classification     -> app.ai.inference (MobileNetV2 or demo fallback)
    Stage 4  confidence evaluation -> app.ai.decision_engine (ACCEPT / REVIEW / REJECT)
"""

from __future__ import annotations

import logging
from dataclasses import dataclass

import numpy as np
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload, selectinload

from app.ai import decision_engine, inference, preprocessing, quality_check
from app.core.config import get_settings
from app.models.eye_image import EyeImage
from app.models.prediction import Prediction
from app.models.report import Report
from app.models.screening import Screening
from app.models.user import User
from app.schemas.image import EyeImageResponse
from app.schemas.report import ReportResponse
from app.schemas.screening import (
    ClassifierInfoResponse,
    QualityReportResponse,
    ScreeningResponse,
    ThresholdsResponse,
)
from app.utils.exceptions import api_error

logger = logging.getLogger(__name__)


@dataclass
class AnalysisOutcome:
    quality: quality_check.QualityResult
    classification: inference.ClassificationResult | None
    decision: decision_engine.DecisionResult
    report_plan: decision_engine.ReportPlan | None


def decode_upload_for_analysis(content: bytes, kind: str) -> np.ndarray:
    """Decode JPG / PNG / PDF bytes into a BGR image, raising a friendly 422 on failure."""
    try:
        image = preprocessing.decode_upload(content, kind)
    except Exception as exc:  # pragma: no cover - defensive
        logger.warning("Failed to decode upload (%s): %s", kind, exc)
        image = None
    if image is None or image.size == 0:
        raise api_error(
            422,
            "UNREADABLE_IMAGE",
            "We could not read an image from this file. Please upload a clear JPG, PNG or PDF eye photo.",
        )
    return image


def analyze_image(image_bgr: np.ndarray) -> AnalysisOutcome:
    """Run stages 2-4 on an already decoded BGR image."""
    settings = get_settings()

    quality = quality_check.check_image_quality(
        image_bgr,
        blur_threshold=settings.ai_blur_threshold,
        min_brightness=settings.ai_min_brightness,
        max_brightness=settings.ai_max_brightness,
        ear_threshold=settings.ai_ear_open_threshold,
        blink_threshold=settings.ai_blink_open_threshold,
    )

    classification = None
    if quality.passed:
        classification = inference.classify_eye_image(image_bgr, quality.eyes)

    decision = decision_engine.evaluate_decision(
        quality=quality,
        classification=classification,
        accept_threshold=settings.ai_accept_threshold,
        review_threshold=settings.ai_review_threshold,
        allow_unverified_accept=settings.ai_allow_unverified_accept,
    )
    report_plan = decision_engine.build_report_plan(decision, classification)

    return AnalysisOutcome(
        quality=quality,
        classification=classification,
        decision=decision,
        report_plan=report_plan,
    )


def run_screening(content: bytes, kind: str) -> AnalysisOutcome:
    """Decode an upload and run stages 2-4 (safe to call in a worker thread)."""
    return analyze_image(decode_upload_for_analysis(content, kind))


def _classifier_info(outcome: AnalysisOutcome) -> dict:
    if outcome.classification is not None:
        return outcome.classification.info()
    return dict(decision_engine.NOT_RUN_CLASSIFIER)


def save_screening(
    db: Session,
    *,
    user: User,
    image: EyeImage,
    outcome: AnalysisOutcome,
) -> tuple[Screening, Report | None]:
    """Persist the screening, its class probabilities and (if any) its report."""
    report: Report | None = None
    if outcome.report_plan is not None:
        report = Report(
            user_id=user.id,
            title=outcome.report_plan.title,
            risk_level=outcome.report_plan.risk_level,
            summary=outcome.report_plan.summary,
            recommendation=outcome.report_plan.recommendation,
        )
        db.add(report)
        db.flush()  # assigns report.id

    classification = outcome.classification
    classifier_info = _classifier_info(outcome)
    scored = outcome.quality.passed and classification is not None

    screening = Screening(
        user_id=user.id,
        eye_image_id=image.id,
        decision=outcome.decision.decision,
        predicted_class=classification.top_class if scored else None,
        confidence=round(float(classification.top_confidence), 6) if scored else None,
        quality=outcome.quality.to_dict(),
        reasons=list(outcome.decision.reasons),
        recommendation=outcome.decision.recommendation,
        model_name=classifier_info["name"],
        model_version=classifier_info["version"],
        classifier_mode=classifier_info["mode"],
        classifier_note=classifier_info["note"],
        report_id=report.id if report is not None else None,
        review_status="pending" if outcome.decision.decision == "review" else "not_required",
    )
    db.add(screening)
    db.flush()  # assigns screening.id

    if scored and classification is not None:
        for rank, (label, probability) in enumerate(classification.ranked_probabilities(), start=1):
            db.add(
                Prediction(
                    screening_id=screening.id,
                    label=label,
                    probability=round(float(probability), 6),
                    rank=rank,
                )
            )

    db.commit()
    db.refresh(screening)
    if report is not None:
        db.refresh(report)
    return screening, report


def _screening_query():
    return select(Screening).options(
        joinedload(Screening.image),
        joinedload(Screening.report),
        selectinload(Screening.predictions),
    )


def load_screening(db: Session, screening_id: int) -> Screening | None:
    stmt = _screening_query().where(Screening.id == screening_id)
    return db.scalars(stmt).unique().one_or_none()


def serialize_screening(screening: Screening) -> ScreeningResponse:
    """Build the API response from a loaded Screening (with image/report/predictions)."""
    settings = get_settings()
    quality_data = screening.quality or {}
    classifier_info = {
        "mode": screening.classifier_mode or "not_run",
        "name": screening.model_name or "Not run",
        "version": screening.model_version or "-",
        "trained": screening.classifier_mode == "trained",
        "note": screening.classifier_note,
    }
    probabilities = {prediction.label: round(float(prediction.probability), 6) for prediction in screening.predictions}

    return ScreeningResponse(
        id=screening.id,
        decision=screening.decision,
        decision_label=decision_engine.DECISION_LABELS.get(screening.decision, screening.decision.upper()),
        predicted_class=screening.predicted_class,
        predicted_class_label=inference.label_for(screening.predicted_class),
        confidence=screening.confidence,
        probabilities=probabilities,
        reasons=list(screening.reasons or []),
        recommendation=screening.recommendation,
        quality=QualityReportResponse.model_validate(quality_data),
        classifier=ClassifierInfoResponse(**classifier_info),
        thresholds=ThresholdsResponse(
            accept=settings.ai_accept_threshold,
            review=settings.ai_review_threshold,
        ),
        report=(
            ReportResponse.model_validate(screening.report).model_copy(
                update={"screening_id": screening.id}
            )
            if screening.report
            else None
        ),
        image=EyeImageResponse.model_validate(screening.image),
        review_status=screening.review_status,
        created_at=screening.created_at,
    )
