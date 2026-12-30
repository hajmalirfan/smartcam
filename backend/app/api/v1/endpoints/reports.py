from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_user
from app.database.connection import get_db
from app.models.report import Report
from app.models.screening import Screening
from app.models.user import User
from app.schemas.report import ReportResponse

router = APIRouter(prefix="/reports", tags=["Reports"])


@router.get(
    "",
    response_model=list[ReportResponse],
    summary="List the signed-in patient's screening reports",
)
def list_reports(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[ReportResponse]:
    stmt = (
        select(Report)
        .where(Report.user_id == current_user.id)
        .order_by(Report.created_at.desc(), Report.id.desc())
    )
    reports = list(db.scalars(stmt).all())
    if not reports:
        return []

    # A report is linked to its screening through screenings.report_id, so map
    # report -> screening here to let the client open the result / PDF.
    rows = db.execute(
        select(Screening.id, Screening.report_id).where(
            Screening.user_id == current_user.id,
            Screening.report_id.in_([report.id for report in reports]),
        )
    ).all()
    screening_by_report = {report_id: screening_id for screening_id, report_id in rows}

    return [
        ReportResponse.model_validate(report).model_copy(
            update={"screening_id": screening_by_report.get(report.id)}
        )
        for report in reports
    ]
