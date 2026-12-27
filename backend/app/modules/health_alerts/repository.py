from collections.abc import Sequence

from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session, load_only

from app.models import HealthAlertPreference, PortfolioAlert, User
from app.modules.health_alerts.schemas import AlertStatus


def active_users(db: Session) -> Sequence[User]:
    return db.scalars(
        select(User).options(load_only(User.id, User.email)).where(User.is_active).order_by(User.id)
    ).all()


def lock_preferences(db: Session, user_ids: list[int]) -> Sequence[HealthAlertPreference]:
    # The refresh, email worker and preference edits serialise on the same account row.
    db.execute(
        insert(HealthAlertPreference).on_conflict_do_nothing(),
        [{"user_id": user_id} for user_id in user_ids],
    )
    return db.scalars(
        select(HealthAlertPreference)
        .where(HealthAlertPreference.user_id.in_(user_ids))
        .order_by(HealthAlertPreference.user_id)
        .with_for_update()
        .execution_options(populate_existing=True)
    ).all()


def open_alerts(db: Session, user_ids: list[int]) -> Sequence[PortfolioAlert]:
    return db.scalars(
        select(PortfolioAlert)
        .where(PortfolioAlert.user_id.in_(user_ids), PortfolioAlert.resolved_on.is_(None))
        .execution_options(populate_existing=True)
    ).all()


def history(
    db: Session, user_id: int, status: AlertStatus | None, limit: int, offset: int
) -> tuple[list[PortfolioAlert], int, int]:
    owned = PortfolioAlert.user_id == user_id
    active = PortfolioAlert.resolved_on.is_(None)
    total, current = db.execute(
        select(func.count(), func.count().filter(active)).select_from(PortfolioAlert).where(owned)
    ).one()
    query = select(PortfolioAlert).where(owned)
    if status:
        query = query.where(active if status == "active" else ~active)
        total = current if status == "active" else total - current
    rows = db.scalars(query.order_by(PortfolioAlert.id.desc()).offset(offset).limit(limit))
    return list(rows), total, current
