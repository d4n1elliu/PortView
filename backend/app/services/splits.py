from collections import defaultdict
from collections.abc import Iterable
from datetime import date
from decimal import Decimal
from itertools import chain

from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.models import Price, StockSplit
from app.services.ledger_errors import InvalidEntry


def active_splits(db: Session, security_ids: set[int] | None = None) -> list[StockSplit]:
    query = (
        select(StockSplit)
        .options(joinedload(StockSplit.security))
        .where(StockSplit.reversed_at.is_(None))
        .order_by(StockSplit.effective_date)
    )
    if security_ids is not None:
        query = query.where(StockSplit.security_id.in_(security_ids))
    return list(db.scalars(query))


def by_ticker(splits: Iterable[StockSplit]) -> dict[str, list[StockSplit]]:
    grouped = defaultdict(list)
    for split in splits:
        grouped[split.security.ticker].append(split)
    return grouped


def event_key(event):
    # The ex-date starts in the new units. Stable ordering preserves same-day executions.
    return (event.effective_date, 0) if isinstance(event, StockSplit) else (event.trade_date, 1)


def timeline(trades, splits):
    return sorted(chain(trades, splits), key=event_key)


def split_units(quantity: Decimal, split: StockSplit) -> Decimal:
    scaled = quantity * split.new_units
    if (scaled * 1_000_000) % split.old_units:
        raise InvalidEntry(
            f"The split on {split.effective_date} produces a fraction beyond six decimal places. Check the issuer's rounding terms."
        )
    result = scaled / split.old_units
    if result >= 10**12:
        raise InvalidEntry("The resulting quantity exceeds the supported range.")
    return result


def price_in_units(price: Price, as_of: date, splits: Iterable[StockSplit]) -> Decimal:
    """Convert an original or already adjusted close to the units held on as_of."""
    numerator = denominator = 1
    for split in splits:
        if price.price_date >= split.effective_date:
            continue
        adjusted = (
            price.adjusted_through >= split.effective_date
            if price.adjusted_through is not None
            else split.legacy_adjusted_from is not None
            and price.price_date >= split.legacy_adjusted_from
        )
        if adjusted and as_of < split.effective_date:
            numerator *= split.new_units
            denominator *= split.old_units
        elif not adjusted and as_of >= split.effective_date:
            numerator *= split.old_units
            denominator *= split.new_units
    return price.close * numerator / denominator
