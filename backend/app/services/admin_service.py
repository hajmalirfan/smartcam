"""Read models and actions for the administrator console."""

from datetime import datetime, timedelta

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.ai import decision_engine, inference
from app.models.audit_log import AuditLog
from app.models.screening import Screening
from app.models.user import User, UserRole
from app.schemas.admin import (
    AdminActivityDay,
    AdminModelInfo,
    AdminOverviewResponse,
    AdminScreeningResponse,
    AdminUserResponse,
)
from app.utils.exceptions import api_error

ACTIVITY_DAYS = 7
DEFAULT_CLASSES = ("normal", "cataract", "pterygium")


def _latest_model_info(db: Session) -> AdminModelInfo:
    latest = db.scalar(
        select(Screening)
        .order_by(Screening.created_at.desc(), Screening.id.desc())
        .limit(1)
    )
    if latest is None or not latest.classifier_mode:
        return AdminModelInfo(mode="not_run", name="No classifier runs yet", version="-", trained=False)
    return AdminModelInfo(
        mode=latest.classifier_mode,
        name=latest.model_name or "Unknown classifier",
        version=latest.model_version or "-",
        trained=latest.classifier_mode == "trained",
    )


def get_overview(db: Session) -> AdminOverviewResponse:
    now = datetime.now().astimezone()
    today_start = now.replace(hour=0, minute=0, second=0, microsecond=0)
    week_start = today_start - timedelta(days=ACTIVITY_DAYS - 1)
    seven_days_ago = now - timedelta(days=ACTIVITY_DAYS)

    # --- Users -------------------------------------------------------------
    user_rows = db.execute(
        select(User.role, User.is_active, func.count(User.id)).group_by(User.role, User.is_active)
    ).all()
    total_users = sum(count for _, _, count in user_rows)
    total_patients = sum(count for role, _, count in user_rows if role == UserRole.PATIENT.value)
    total_admins = sum(count for role, _, count in user_rows if role == UserRole.ADMIN.value)
    active_users = sum(count for _, is_active, count in user_rows if is_active)
    new_users_last_7_days = (
        db.scalar(select(func.count(User.id)).where(User.created_at >= seven_days_ago)) or 0
    )

    # --- Screenings --------------------------------------------------------
    total_screenings = db.scalar(select(func.count(Screening.id))) or 0
    screenings_last_7_days = (
        db.scalar(
            select(func.count(Screening.id)).where(Screening.created_at >= seven_days_ago)
        )
        or 0
    )
    decision_rows = db.execute(
        select(Screening.decision, func.count(Screening.id)).group_by(Screening.decision)
    ).all()
    decision_counts = {decision: count for decision, count in decision_rows}
    pending_reviews = (
        db.scalar(
            select(func.count(Screening.id)).where(Screening.review_status == "pending")
        )
        or 0
    )

    analysed = (
        db.scalar(
            select(func.count(Screening.id)).where(
                Screening.predicted_class.is_not(None), Screening.confidence.is_not(None)
            )
        )
        or 0
    )
    avg_confidence = db.scalar(
        select(func.avg(Screening.confidence)).where(
            Screening.predicted_class.is_not(None), Screening.confidence.is_not(None)
        )
    )

    class_distribution = {name: 0 for name in DEFAULT_CLASSES}
    class_rows = db.execute(
        select(Screening.predicted_class, func.count(Screening.id))
        .where(Screening.predicted_class.is_not(None))
        .group_by(Screening.predicted_class)
    ).all()
    for class_name, count in class_rows:
        class_distribution[class_name] = class_distribution.get(class_name, 0) + count

    # --- Seven-day activity series ----------------------------------------
    days: list[AdminActivityDay] = []
    day_lookup: dict[str, AdminActivityDay] = {}
    for offset in range(ACTIVITY_DAYS - 1, -1, -1):
        day = (today_start - timedelta(days=offset)).date()
        entry = AdminActivityDay(date=day.isoformat(), label=day.strftime("%a"))
        days.append(entry)
        day_lookup[day.isoformat()] = entry

    activity_rows = db.execute(
        select(func.date(Screening.created_at), Screening.decision, func.count(Screening.id))
        .where(Screening.created_at >= week_start, Screening.created_at <= now)
        .group_by(func.date(Screening.created_at), Screening.decision)
    ).all()
    for day_value, decision, count in activity_rows:
        entry = day_lookup.get(day_value.isoformat() if hasattr(day_value, "isoformat") else str(day_value))
        if entry is None:
            continue
        entry.total += count
        if decision in ("accept", "review", "reject"):
            setattr(entry, decision, getattr(entry, decision) + count)

    return AdminOverviewResponse(
        total_users=total_users,
        total_patients=total_patients,
        total_admins=total_admins,
        active_users=active_users,
        new_users_last_7_days=new_users_last_7_days,
        total_screenings=total_screenings,
        screenings_last_7_days=screenings_last_7_days,
        pending_reviews=pending_reviews,
        accepted=decision_counts.get("accept", 0),
        in_review=decision_counts.get("review", 0),
        rejected=decision_counts.get("reject", 0),
        analysed=analysed,
        avg_confidence=round(float(avg_confidence), 4) if avg_confidence is not None else None,
        class_distribution=class_distribution,
        activity=days,
        model=_latest_model_info(db),
    )


def _serialize_user(user: User, screening_count: int, last_screening_at: datetime | None) -> AdminUserResponse:
    return AdminUserResponse(
        id=user.id,
        email=user.email,
        full_name=user.full_name,
        role=user.role,
        is_active=user.is_active,
        created_at=user.created_at,
        screening_count=int(screening_count or 0),
        last_screening_at=last_screening_at,
    )


def list_users(db: Session, *, search: str | None = None, limit: int = 100) -> list[AdminUserResponse]:
    stats = (
        select(
            Screening.user_id.label("user_id"),
            func.count(Screening.id).label("screening_count"),
            func.max(Screening.created_at).label("last_screening_at"),
        )
        .group_by(Screening.user_id)
        .subquery()
    )
    stmt = (
        select(
            User,
            func.coalesce(stats.c.screening_count, 0),
            stats.c.last_screening_at,
        )
        .outerjoin(stats, stats.c.user_id == User.id)
        .order_by(User.created_at.desc(), User.id.desc())
        .limit(limit)
    )
    if search and search.strip():
        pattern = f"%{search.strip()}%"
        stmt = stmt.where(or_(User.email.ilike(pattern), User.full_name.ilike(pattern)))

    rows = db.execute(stmt).all()
    return [_serialize_user(user, count, last_at) for user, count, last_at in rows]


def set_user_active(db: Session, *, user_id: int, is_active: bool, actor: User) -> AdminUserResponse:
    target = db.get(User, user_id)
    if target is None:
        raise api_error(404, "USER_NOT_FOUND", "User not found.")

    if target.id == actor.id and not is_active:
        raise api_error(400, "CANNOT_DISABLE_SELF", "You cannot deactivate your own account.")

    if target.role == UserRole.ADMIN.value and not is_active:
        active_admins = (
            db.scalar(
                select(func.count(User.id)).where(
                    User.role == UserRole.ADMIN.value, User.is_active.is_(True)
                )
            )
            or 0
        )
        if active_admins <= 1:
            raise api_error(
                400,
                "LAST_ADMIN",
                "At least one active administrator account is required.",
            )

    if target.is_active != is_active:
        target.is_active = is_active
        db.add(
            AuditLog(
                user_id=actor.id,
                action="admin_user_activated" if is_active else "admin_user_deactivated",
                ip_address=None,
            )
        )
        db.commit()
        db.refresh(target)

    screening_count = (
        db.scalar(select(func.count(Screening.id)).where(Screening.user_id == target.id)) or 0
    )
    last_screening_at = db.scalar(
        select(func.max(Screening.created_at)).where(Screening.user_id == target.id)
    )
    return _serialize_user(target, screening_count, last_screening_at)


def list_screenings(
    db: Session,
    *,
    decision: str | None = None,
    search: str | None = None,
    limit: int = 50,
) -> list[AdminScreeningResponse]:
    stmt = (
        select(Screening, User)
        .join(User, User.id == Screening.user_id)
        .order_by(Screening.created_at.desc(), Screening.id.desc())
        .limit(limit)
    )
    if decision:
        stmt = stmt.where(Screening.decision == decision)
    if search and search.strip():
        pattern = f"%{search.strip()}%"
        stmt = stmt.where(or_(User.email.ilike(pattern), User.full_name.ilike(pattern)))

    rows = db.execute(stmt).all()
    return [
        AdminScreeningResponse(
            id=screening.id,
            user_id=screening.user_id,
            patient_name=patient.full_name,
            patient_email=patient.email,
            decision=screening.decision,
            decision_label=decision_engine.DECISION_LABELS.get(
                screening.decision, screening.decision.upper()
            ),
            predicted_class=screening.predicted_class,
            predicted_class_label=inference.label_for(screening.predicted_class),
            confidence=screening.confidence,
            review_status=screening.review_status,
            classifier_mode=screening.classifier_mode,
            model_name=screening.model_name,
            created_at=screening.created_at,
        )
        for screening, patient in rows
    ]
