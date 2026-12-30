from datetime import datetime

from sqlalchemy import JSON, DateTime, Float, ForeignKey, Integer, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.base import Base


class Screening(Base):
    """One run of the eye-screening pipeline (quality -> classification -> decision)."""

    __tablename__ = "screenings"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    eye_image_id: Mapped[int] = mapped_column(
        ForeignKey("eye_images.id", ondelete="CASCADE"), nullable=False, index=True
    )

    # Three-way decision: accept | review | reject
    decision: Mapped[str] = mapped_column(String(16), nullable=False, index=True)
    predicted_class: Mapped[str | None] = mapped_column(String(32), nullable=True)
    confidence: Mapped[float | None] = mapped_column(Float, nullable=True)

    # Full Stage-2 quality report (checks, blur score, brightness, eye info).
    quality: Mapped[dict] = mapped_column(JSON, nullable=False, default=dict)
    reasons: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    recommendation: Mapped[str | None] = mapped_column(Text, nullable=True)

    # Classifier provenance so every result is traceable.
    model_name: Mapped[str | None] = mapped_column(String(80), nullable=True)
    model_version: Mapped[str | None] = mapped_column(String(40), nullable=True)
    classifier_mode: Mapped[str | None] = mapped_column(String(32), nullable=True)
    classifier_note: Mapped[str | None] = mapped_column(Text, nullable=True)

    # Human-review workflow for HUMAN REVIEW results.
    report_id: Mapped[int | None] = mapped_column(
        ForeignKey("reports.id", ondelete="SET NULL"), nullable=True
    )
    review_status: Mapped[str] = mapped_column(
        String(20), nullable=False, default="not_required", server_default="not_required", index=True
    )
    reviewed_by: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    review_note: Mapped[str | None] = mapped_column(Text, nullable=True)

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    image = relationship("EyeImage", lazy="joined")
    report = relationship("Report", lazy="joined")
    predictions = relationship(
        "Prediction",
        back_populates="screening",
        cascade="all, delete-orphan",
        lazy="selectin",
        order_by="Prediction.rank",
    )
