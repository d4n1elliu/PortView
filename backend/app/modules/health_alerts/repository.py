from collections.abc import Sequence
from datetime import datetime
from uuid import UUID

from sqlalchemy import Row, func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session, load_only

from app.models import HealthAlertPreference, PortfolioAlert, User
from app.modules.health_alerts.schemas import AlertKind, AlertStatus


def active_users(db: Session) -> Sequence[User]:
    return db.scalars(
        select(User)
        .options(load_only(User.id, User.email, User.role))
        .where(User.is_active)
        .order_by(User.id)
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
    db: Session,
    user_id: int,
    status: AlertStatus | None,
    limit: int,
    offset: int,
    kind: AlertKind | None,
) -> tuple[list[PortfolioAlert], int, int]:
    owned = PortfolioAlert.user_id == user_id
    if kind:
        owned &= PortfolioAlert.details["kind"].as_string() == kind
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


def lock_next_batch(db: Session) -> Row[HealthAlertPreference, User, UUID, datetime] | None:
    return db.execute(
        select(HealthAlertPreference, User, PortfolioAlert.batch_id, PortfolioAlert.next_attempt_at)
        .select_from(HealthAlertPreference)
        .join(User, User.id == HealthAlertPreference.user_id)
        .join(PortfolioAlert, PortfolioAlert.user_id == User.id)
        .where(PortfolioAlert.email_status == "pending")
        .order_by(PortfolioAlert.next_attempt_at, PortfolioAlert.id)
        .limit(1)
        .with_for_update(of=HealthAlertPreference, skip_locked=True)
        .execution_options(populate_existing=True)
    ).one_or_none()


def pending_batch(db: Session, user_id: int, batch_id: UUID) -> Sequence[PortfolioAlert]:
    return db.scalars(
        select(PortfolioAlert)
        .where(
            PortfolioAlert.user_id == user_id,
            PortfolioAlert.batch_id == batch_id,
            PortfolioAlert.email_status == "pending",
        )
        .order_by(PortfolioAlert.id)
        .execution_options(populate_existing=True)
    ).all()
