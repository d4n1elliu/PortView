from collections.abc import Iterable, Sequence
from datetime import date

from sqlalchemy import Row, delete, func, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session, contains_eager, load_only

from app.models import Price, PriceAlert, PriceAlertEmail, Security, User, WatchlistEntry


def upsert_entry(db: Session, user_id: int, security_id: int, values: dict[str, object]) -> None:
    statement = insert(WatchlistEntry).values(user_id=user_id, security_id=security_id, **values)
    db.execute(
        statement.on_conflict_do_update(index_elements=["user_id", "security_id"], set_=values)
    )


def delete_entry(db: Session, user_id: int, security_id: int) -> None:
    db.execute(
        delete(WatchlistEntry).where(
            WatchlistEntry.user_id == user_id, WatchlistEntry.security_id == security_id
        )
    )


def entries_for_user(db: Session, user_id: int) -> list[WatchlistEntry]:
    query = (
        select(WatchlistEntry)
        .join(WatchlistEntry.security)
        .options(contains_eager(WatchlistEntry.security))
        .where(WatchlistEntry.user_id == user_id)
        .order_by(Security.ticker)
    )
    return list(db.scalars(query))


def lock_active_targets(db: Session) -> Sequence[Row[WatchlistEntry, User]]:
    # Serialise new deliveries with opt-outs and concurrent refreshes.
    query = (
        select(WatchlistEntry, User)
        .join(WatchlistEntry.security)
        .join(User, User.id == WatchlistEntry.user_id)
        .options(
            contains_eager(WatchlistEntry.security),
            load_only(User.id, User.role, User.price_alert_emails),
        )
        .where(WatchlistEntry.target_price.is_not(None), User.is_active)
        .order_by(WatchlistEntry.user_id, WatchlistEntry.security_id)
        .with_for_update(of=(WatchlistEntry, User))
    )
    return db.execute(query.execution_options(populate_existing=True)).all()


def prices_between(db: Session, ids: set[int], first: date, today: date) -> Iterable[Price]:
    recent = (
        select(Price)
        .where(Price.security_id.in_(ids), Price.price_date.between(first, today))
        .order_by(Price.price_date)
        .execution_options(populate_existing=True)
    )
    return db.scalars(recent)


def cancel_pending_emails(db: Session, user_id: int) -> None:
    owned = select(PriceAlert.id).where(PriceAlert.user_id == user_id)
    db.execute(
        update(PriceAlertEmail)
        .where(PriceAlertEmail.alert_id.in_(owned), PriceAlertEmail.status == "pending")
        .values(status="cancelled")
    )


def alert_page(
    db: Session, user_id: int, unread_only: bool, limit: int, offset: int, ticker: str
) -> tuple[Iterable[Row[PriceAlert, str]], int, int]:
    owned = PriceAlert.user_id == user_id
    if ticker:
        matching = select(Security.id).where(Security.ticker.icontains(ticker, autoescape=True))
        owned &= PriceAlert.security_id.in_(matching)
    unread = PriceAlert.is_read.is_(False)
    total, remaining = db.execute(
        select(func.count(), func.count().filter(unread)).select_from(PriceAlert).where(owned)
    ).one()
    query = select(PriceAlert, Security.ticker).join(Security).where(owned)
    if unread_only:
        query = query.where(unread)
    rows = db.execute(
        query.order_by(PriceAlert.price_date.desc(), PriceAlert.id.desc())
        .limit(limit)
        .offset(offset)
    )
    return rows, total, remaining


def mark_read(db: Session, user_id: int, ids: list[int]) -> None:
    db.execute(
        update(PriceAlert)
        .where(PriceAlert.user_id == user_id, PriceAlert.id.in_(ids), PriceAlert.is_read.is_(False))
        .values(is_read=True)
    )


def price_for_alert(db: Session, alert: PriceAlert) -> Price | None:
    return db.scalar(
        select(Price).where(
            Price.security_id == alert.security_id, Price.price_date == alert.price_date
        )
    )


def lock_next_delivery(db: Session) -> Row[PriceAlertEmail, PriceAlert, User, str] | None:
    query = (
        select(PriceAlertEmail, PriceAlert, User, Security.ticker)
        .select_from(PriceAlertEmail)
        .join(PriceAlertEmail.alert)
        .join(User, User.id == PriceAlert.user_id)
        .join(Security, Security.id == PriceAlert.security_id)
        .where(PriceAlertEmail.status == "pending")
        .order_by(PriceAlertEmail.next_attempt_at, PriceAlertEmail.alert_id)
        .limit(1)
        .with_for_update(of=PriceAlertEmail, skip_locked=True)
        .execution_options(populate_existing=True)
    )
    return db.execute(query).one_or_none()
