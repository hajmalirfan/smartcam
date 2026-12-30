from datetime import datetime

from pydantic import BaseModel, Field


class AdminActivityDay(BaseModel):
    date: str
    label: str
    total: int = 0
    accept: int = 0
    review: int = 0
    reject: int = 0


class AdminModelInfo(BaseModel):
    mode: str
    name: str
    version: str
    trained: bool


class AdminOverviewResponse(BaseModel):
    total_users: int
    total_patients: int
    total_admins: int
    active_users: int
    new_users_last_7_days: int
    total_screenings: int
    screenings_last_7_days: int
    pending_reviews: int
    accepted: int
    in_review: int
    rejected: int
    analysed: int
    avg_confidence: float | None = None
    class_distribution: dict[str, int] = Field(default_factory=dict)
    activity: list[AdminActivityDay] = Field(default_factory=list)
    model: AdminModelInfo


class AdminUserResponse(BaseModel):
    id: int
    email: str
    full_name: str | None = None
    role: str
    is_active: bool
    created_at: datetime
    screening_count: int = 0
    last_screening_at: datetime | None = None


class UserStatusUpdateRequest(BaseModel):
    is_active: bool


class AdminScreeningResponse(BaseModel):
    id: int
    user_id: int
    patient_name: str | None = None
    patient_email: str
    decision: str
    decision_label: str
    predicted_class: str | None = None
    predicted_class_label: str | None = None
    confidence: float | None = None
    review_status: str
    classifier_mode: str | None = None
    model_name: str | None = None
    created_at: datetime
