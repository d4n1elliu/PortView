from collections import defaultdict
from datetime import date, timedelta

from sqlalchemy.orm import Session

from app import config
from app.domain.pricing import price_status
from app.models import PriceAlert, PriceAlertEmail, User
from app.modules.watchlist import repository
from app.modules.watchlist.schemas import AlertEmailSettings, AlertPage, PriceAlertRead, PriceTarget
from app.portfolio_scope import owner_for, portfolio_for
from app.services import users
from app.services.splits import active_splits, by_ticker, price_in_units


def record_price_alerts(db: Session, today: date, previous_dates: dict[int, date]) -> None:
    entries = repository.lock_active_targets(db)
    if not entries:
        return

    ids = {entry.security_id for entry, _ in entries}
    portfolios = {}
    first = today
    while price_status(first - timedelta(days=1), today) == "current":
        first -= timedelta(days=1)
    prices = defaultdict(list)
    for price in repository.prices_between(db, ids, first, today):
        prices[price.security_id].append(price)

    for entry, user in entries:
        owner = owner_for(user)
        if owner not in portfolios:
            with portfolio_for(db, user):
                portfolios[owner] = by_ticker(active_splits(db, ids))
        changes = portfolios[owner].get(entry.security.ticker, [])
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
                if user.price_alert_emails:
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
        repository.cancel_pending_emails(db, user_id)
    db.commit()
    return email_settings(user)


def list_alerts(
    db: Session, user_id: int, unread_only: bool, limit: int, offset: int, ticker: str
) -> AlertPage:
    rows, total, remaining = repository.alert_page(db, user_id, unread_only, limit, offset, ticker)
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
    repository.mark_read(db, user_id, ids)
    db.commit()
