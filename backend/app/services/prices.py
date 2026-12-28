from collections.abc import Sequence
from dataclasses import dataclass
from datetime import date, timedelta
from decimal import Decimal

from sqlalchemy import and_, func, select, true
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session, contains_eager, joinedload

from app.domain.pricing import DailyClose, PriceStatus, price_status
from app.models import Price, Security, StockSplit, Trade
from app.services.inserts import insert_missing
from app.services.market_time import market_today
from app.services.splits import active_splits, price_in_units
from app.services.trades import active_trade


@dataclass(frozen=True)
class PriceSnapshot:
    status: PriceStatus
    close: Decimal | None = None
    price_date: date | None = None
    day_change: Decimal | None = None
    previous_price_date: date | None = None


def price_snapshot(
    latest: Price | None, previous: Price | None, as_of: date, splits: Sequence[StockSplit]
) -> PriceSnapshot:
    status = price_status(latest.price_date if latest else None, as_of)
    if latest is None or status == "missing":
        return PriceSnapshot("missing")

    day = latest.price_date
    close = price_in_units(latest, as_of, splits)
    # Without an exchange calendar a holiday cannot be distinguished from a missing close.
    gap = timedelta(days=3 if day.weekday() == 0 else 1)
    if (
        status == "current"
        and day.weekday() < 5
        and previous is not None
        and day - previous.price_date == gap
    ):
        prior_close = price_in_units(previous, as_of, splits)
        if prior_close > 0:
            return PriceSnapshot(status, close, day, close / prior_close - 1, previous.price_date)
    return PriceSnapshot(status, close, day)


def _latest_dates(up_to: date):
    return (
        select(Price.security_id, func.max(Price.price_date).label("price_date"))
        .where(Price.price_date <= up_to)
        .group_by(Price.security_id)
    )


def latest_prices(
    db: Session, up_to: date | None = None, *, security_ids: set[int] | None = None
) -> dict[str, Price]:
    """Return each ticker's latest close by the selected date, defaulting to today."""
    dates = _latest_dates(up_to or market_today())
    if security_ids is not None:
        dates = dates.where(Price.security_id.in_(security_ids))
    latest_dates = dates.subquery()
    statement = (
        select(Price)
        .join(
            latest_dates,
            and_(
                Price.security_id == latest_dates.c.security_id,
                Price.price_date == latest_dates.c.price_date,
            ),
        )
        .options(joinedload(Price.security))
    )
    return {price.security.ticker: price for price in db.scalars(statement)}


def latest_price_pairs(
    db: Session, up_to: date, security_ids: set[int]
) -> tuple[dict[str, Price], dict[str, Price]]:
    """Fetch at most two closes per requested security using the security/date index."""
    if not security_ids:
        return {}, {}
    recent = (
        select(Price.id)
        .where(Price.security_id == Security.id, Price.price_date <= up_to)
        .order_by(Price.price_date.desc())
        .limit(2)
        .correlate(Security)
        .lateral()
    )
    statement = (
        select(Price)
        .select_from(Security)
        .join(recent, true())
        .join(Price, Price.id == recent.c.id)
        .options(contains_eager(Price.security))
        .where(Security.id.in_(security_ids))
        .order_by(Price.price_date.desc())
    )
    latest: dict[str, Price] = {}
    previous: dict[str, Price] = {}
    for price in db.scalars(statement):
        ticker = price.security.ticker
        if ticker in latest:
            previous[ticker] = price
        else:
            latest[ticker] = price
    return latest, previous


def list_prices_of_traded_securities(
    db: Session, *, up_to: date | None = None, security_ids: set[int] | None = None
) -> list[Price]:
    """Return closes for the given traded securities or all securities with active trades."""
    traded = (
        security_ids
        if security_ids is not None
        else select(Trade.security_id).where(active_trade())
    )
    statement = (
        select(Price)
        .options(joinedload(Price.security))
        .where(
            Price.price_date <= (up_to or market_today()),
            Price.security_id.in_(traded),
        )
    )
    return list(db.scalars(statement))


def list_prices_of_security(db: Session, security_id: int) -> list[DailyClose]:
    """Chart and benchmark series use today's units across the whole date range."""
    prices, _ = price_history(db, security_id, market_today())
    return prices


def price_history(
    db: Session, security_id: int, as_of: date
) -> tuple[list[DailyClose], PriceSnapshot]:
    splits = active_splits(db, {security_id})
    statement = (
        select(Price)
        .where(Price.security_id == security_id, Price.price_date <= as_of)
        .order_by(Price.price_date)
    )
    prices = []
    latest = previous = None
    for row in db.scalars(statement):
        previous, latest = latest, row
        prices.append(DailyClose(row.price_date, price_in_units(row, as_of, splits), as_of))
    return prices, price_snapshot(latest, previous, as_of, splits)


def latest_price_dates(db: Session, up_to: date | None = None) -> dict[int, date]:
    """Return each security's latest close date by security id."""
    return dict(db.execute(_latest_dates(up_to or market_today())).all())


def save_closes(db: Session, security_id: int, closes: Sequence[DailyClose]) -> int:
    """Save the closes, replacing any price already stored for the same day.

    Returns how many were saved. The caller commits.
    """
    if not closes:
        return 0
    statement = insert(Price).values(
        [
            {
                "security_id": security_id,
                "price_date": close.price_date,
                "close": close.close,
                "adjusted_through": close.adjusted_through,
            }
            for close in closes
        ]
    )
    statement = statement.on_conflict_do_update(
        index_elements=["security_id", "price_date"],
        set_={
            "close": statement.excluded.close,
            "adjusted_through": statement.excluded.adjusted_through,
        },
    )
    db.execute(statement)
    return len(closes)


def insert_new_closes(db: Session, security_id: int, closes: Sequence[DailyClose]) -> int:
    """Save the closes, leaving alone any day that already has a price.

    Returns how many were added. The caller commits.
    """
    if not closes:
        return 0
    rows = [
        {
            "security_id": security_id,
            "price_date": close.price_date,
            "close": close.close,
            "adjusted_through": close.adjusted_through,
        }
        for close in closes
    ]
    return len(insert_missing(db, Price, rows, ["security_id", "price_date"], Price.id))
