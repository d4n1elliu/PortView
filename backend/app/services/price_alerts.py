from collections import defaultdict
from datetime import date, timedelta

from sqlalchemy import func, select, update
from sqlalchemy.orm import Session, contains_eager

from app import config
from app.models import Price, PriceAlert, PriceAlertEmail, Security, User, WatchlistEntry
from app.schemas.watchlist import AlertEmailSettings, AlertPage, PriceAlertRead, PriceTarget
from app.services import users
from app.services.price_quality import price_status
from app.services.splits import active_splits, by_ticker, price_in_units


def record_price_alerts(db: Session, today: date, previous_dates: dict[int, date]) -> None:
    # Serialise new deliveries with opt-outs and concurrent refreshes.
    query = (
        select(WatchlistEntry, User.price_alert_emails)
        .join(WatchlistEntry.security)
        .join(User, User.id == WatchlistEntry.user_id)
        .options(contains_eager(WatchlistEntry.security))
        .where(WatchlistEntry.target_price.is_not(None), User.is_active)
        .order_by(WatchlistEntry.user_id, WatchlistEntry.security_id)
        .with_for_update(of=(WatchlistEntry, User))
    )
    entries = db.execute(query.execution_options(populate_existing=True)).all()
    if not entries:
        return

    ids = {entry.security_id for entry, _ in entries}
    splits = by_ticker(active_splits(db, ids))
    first = today
    while price_status(first - timedelta(days=1), today) == "current":
        first -= timedelta(days=1)
    recent = (
        select(Price)
        .where(Price.security_id.in_(ids), Price.price_date.between(first, today))
        .order_by(Price.price_date)
        .execution_options(populate_existing=True)
    )
    prices = defaultdict(list)
    for price in db.scalars(recent):
        prices[price.security_id].append(price)

    for entry, email_enabled in entries:
        changes = splits.get(entry.security.ticker, [])
        if entry.split_ids != [split.id for split in changes]:
            continue
        target = PriceTarget(direction=entry.direction, price=entry.target_price)
        history = prices[entry.security_id]
        if entry.checked_through is None:
            # Existing targets start at the last close before the first refresh.
            entry.checked_through = previous_dates.get(entry.security_id, today - timedelta(days=1))
            for price in history:
                if price.price_date == entry.checked_through:
                    entry.was_reached = target.reached(price_in_units(price, today, changes))

        for price in history:
            if price.price_date <= entry.checked_through:
                continue
            close = price_in_units(price, today, changes)
            reached = target.reached(close)
            if reached and not entry.was_reached:
                alert = PriceAlert(
                    user_id=entry.user_id,
                    security_id=entry.security_id,
                    currency=entry.security.currency,
                    price_date=price.price_date,
                    close=close,
                    direction=target.direction,
                    target_price=target.price,
                )
                db.add(alert)
                if email_enabled:
                    db.add(PriceAlertEmail(alert=alert))
            entry.was_reached = reached
            entry.checked_through = price.price_date


def email_settings(user: User) -> AlertEmailSettings:
    return AlertEmailSettings(
        enabled=user.price_alert_emails,
        available=not users.password_is_locked(user) and config.price_alert_mail() is not None,
    )


def set_email_preference(db: Session, user_id: int, enabled: bool) -> AlertEmailSettings | None:
    user = db.get(User, user_id, with_for_update=True, populate_existing=True)
    if user is None or not user.is_active or (enabled and not email_settings(user).available):
        return None
    user.price_alert_emails = enabled
    if not enabled:
        owned = select(PriceAlert.id).where(PriceAlert.user_id == user_id)
        db.execute(
            update(PriceAlertEmail)
            .where(PriceAlertEmail.alert_id.in_(owned), PriceAlertEmail.status == "pending")
            .values(status="cancelled")
        )
    db.commit()
    return email_settings(user)


def list_alerts(db: Session, user_id: int, unread_only: bool, limit: int, offset: int) -> AlertPage:
    owned = PriceAlert.user_id == user_id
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
    return AlertPage(
        items=[
            PriceAlertRead(
                id=alert.id,
                ticker=ticker,
                currency=alert.currency,
                price_date=alert.price_date,
                close=alert.close,
                target=PriceTarget(direction=alert.direction, price=alert.target_price),
                is_read=alert.is_read,
            )
            for alert, ticker in rows
        ],
        total=remaining if unread_only else total,
        unread=remaining,
        limit=limit,
        offset=offset,
    )


def mark_read(db: Session, user_id: int, ids: list[int]) -> None:
    db.execute(
        update(PriceAlert)
        .where(PriceAlert.user_id == user_id, PriceAlert.id.in_(ids), PriceAlert.is_read.is_(False))
        .values(is_read=True)
    )
    db.commit()
