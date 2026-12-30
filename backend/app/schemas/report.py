from datetime import datetime

from pydantic import BaseModel, ConfigDict


class ReportResponse(BaseModel):
    """Public representation of a patient's screening report."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    title: str
    risk_level: str | None = None
    summary: str | None = None
    recommendation: str | None = None
    created_at: datetime
    # Screening that produced this report (used for the result page + PDF download).
    screening_id: int | None = None
