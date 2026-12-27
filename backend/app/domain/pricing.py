from dataclasses import dataclass
from datetime import date
from decimal import Decimal
from typing import Literal

ASX_SUFFIX = ".AX"
MAX_PRICE_AGE_WEEKDAYS = 3

PriceStatus = Literal["current", "stale", "missing"]


@dataclass(frozen=True)
class DailyClose:
    price_date: date
    close: Decimal
    adjusted_through: date | None = None
    adjusted_close: Decimal | None = None


def price_status(price_date: date | None, as_of: date) -> PriceStatus:
    if price_date is None or price_date > as_of:
        return "missing"

    # Count weekdays after the close, including the valuation date.
    weeks, days = divmod((as_of - price_date).days, 7)
    weekdays = weeks * 5 + sum((price_date.weekday() + n) % 7 < 5 for n in range(1, days + 1))
    return "stale" if weekdays > MAX_PRICE_AGE_WEEKDAYS else "current"
