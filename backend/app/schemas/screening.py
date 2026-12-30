from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from app.schemas.image import EyeImageResponse
from app.schemas.report import ReportResponse


class QualityCheckResponse(BaseModel):
    key: str
    label: str
    passed: bool
    value: float | int | str | None = None
    threshold: float | int | list[float] | str | None = None
    message: str


class QualityReportResponse(BaseModel):
    passed: bool
    checks: list[QualityCheckResponse] = Field(default_factory=list)
    blur_score: float = 0.0
    brightness: float = 0.0
    width: int = 0
    height: int = 0
    eye_detected: bool = False
    eyes_open: bool = False
    eyes_found: int = 0
    method: str | None = None


class ClassifierInfoResponse(BaseModel):
    mode: str  # trained | heuristic_demo | not_run
    name: str
    version: str
    trained: bool
    note: str | None = None


class ThresholdsResponse(BaseModel):
    accept: float
    review: float


class ScreeningResponse(BaseModel):
    """Everything the patient portal needs to render one screening result."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    decision: str  # accept | review | reject
    decision_label: str  # ACCEPT | HUMAN REVIEW | REJECT
    predicted_class: str | None = None
    predicted_class_label: str | None = None
    confidence: float | None = None
    probabilities: dict[str, float] = Field(default_factory=dict)
    reasons: list[str] = Field(default_factory=list)
    recommendation: str | None = None
    quality: QualityReportResponse
    classifier: ClassifierInfoResponse
    thresholds: ThresholdsResponse
    report: ReportResponse | None = None
    image: EyeImageResponse
    review_status: str = "not_required"
    created_at: datetime


class ReviewQueueItemResponse(ScreeningResponse):
    patient_name: str | None = None
    patient_email: str


class ReviewRequest(BaseModel):
    decision: Literal["accept", "reject"]
    note: str | None = Field(default=None, max_length=1000)
