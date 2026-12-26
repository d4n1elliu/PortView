from datetime import date
from typing import Literal

PriceStatus = Literal["current", "stale", "missing"]
MAX_PRICE_AGE_WEEKDAYS = 3


def price_status(price_date: date | None, as_of: date) -> PriceStatus:
    if price_date is None or price_date > as_of:
        return "missing"

    # Count weekdays after the close, including the valuation date.
    weeks, days = divmod((as_of - price_date).days, 7)
    weekdays = weeks * 5 + sum((price_date.weekday() + n) % 7 < 5 for n in range(1, days + 1))
    return "stale" if weekdays > MAX_PRICE_AGE_WEEKDAYS else "current"
