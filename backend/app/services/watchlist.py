from datetime import date, timedelta

from sqlalchemy import delete, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session, contains_eager

from app.models import Price, Security, StockSplit, WatchlistEntry
from app.schemas.watchlist import PriceTarget, WatchlistItem
from app.services.market_time import market_today
from app.services.price_quality import price_status
from app.services.prices import latest_prices
from app.services.securities import lock_securities
from app.services.splits import active_splits, by_ticker, price_in_units


def save_entry(db: Session, user_id: int, security_id: int, target: PriceTarget | None) -> None:
    lock_securities(db, {security_id})
    splits = active_splits(db, {security_id}) if target else []
    checked_through = None
    was_reached = False
    if target:
        today = market_today()
        prices = latest_prices(db, today, security_ids={security_id})
        price = next(iter(prices.values()), None)
        checked_through = today - timedelta(days=1)
        if price and price_status(price.price_date, today) == "current":
            checked_through = max(price.price_date, checked_through)
            was_reached = target.reached(price_in_units(price, today, splits))
    values = {
        "direction": target.direction if target else None,
        "target_price": target.price if target else None,
        "split_ids": [split.id for split in splits],
        "checked_through": checked_through,
        "was_reached": was_reached,
    }
    statement = insert(WatchlistEntry).values(user_id=user_id, security_id=security_id, **values)
    db.execute(
        statement.on_conflict_do_update(index_elements=["user_id", "security_id"], set_=values)
    )
    db.commit()


def remove_entry(db: Session, user_id: int, security_id: int) -> None:
    db.execute(
        delete(WatchlistEntry).where(
            WatchlistEntry.user_id == user_id, WatchlistEntry.security_id == security_id
        )
    )
    db.commit()


def watchlist(db: Session, user_id: int) -> list[WatchlistItem]:
    query = (
        select(WatchlistEntry)
        .join(WatchlistEntry.security)
        .options(contains_eager(WatchlistEntry.security))
        .where(WatchlistEntry.user_id == user_id)
        .order_by(Security.ticker)
    )
    entries = list(db.scalars(query))
    if not entries:
        return []

    today = market_today()
    ids = {entry.security_id for entry in entries}
    prices = latest_prices(db, today, security_ids=ids)
    splits = by_ticker(active_splits(db, ids))
    return [
        _item(
            entry, prices.get(entry.security.ticker), splits.get(entry.security.ticker, []), today
        )
        for entry in entries
    ]


def _item(
    entry: WatchlistEntry, price: Price | None, splits: list[StockSplit], today: date
) -> WatchlistItem:
    day = price.price_date if price else None
    close = price_in_units(price, today, splits) if price else None
    target = (
        PriceTarget(direction=entry.direction, price=entry.target_price)
        if entry.target_price is not None
        else None
    )
    item = WatchlistItem(
        ticker=entry.security.ticker,
        name=entry.security.name,
        currency=entry.security.currency,
        close=close,
        price_date=day,
        price_status=price_status(day, today),
        target=target,
        status="watching",
    )
    if target is None:
        return item

    # A new or reversed split can change the units behind a saved target.
    if entry.split_ids != [split.id for split in splits]:
        item.status = "review"
    elif close is None or item.price_status != "current":
        item.status = "unavailable"
    elif target.reached(close):
        item.status = "reached"
    else:
        item.status = "pending"
        item.move_to_target = (target.price - close) / close
    return item
