from datetime import UTC, date, datetime, timedelta
from unittest.mock import patch

import pytest

from app.domain.pricing import price_status
from app.services.market_time import market_today

FRIDAY = date(2026, 11, 13)


@pytest.mark.parametrize(
    ("midnight_utc", "new_day"),
    [
        (datetime(2026, 6, 30, 14, tzinfo=UTC), date(2026, 7, 1)),
        (datetime(2026, 12, 31, 13, tzinfo=UTC), date(2027, 1, 1)),
    ],
)
def test_market_date_changes_at_sydney_midnight(midnight_utc, new_day):
    instant = midnight_utc - timedelta(seconds=1)
    with patch("app.services.market_time.datetime") as clock:
        clock.now.side_effect = lambda zone: instant.astimezone(zone)
        assert market_today() == new_day - timedelta(days=1)
        instant = midnight_utc
        assert market_today() == new_day


@pytest.mark.parametrize(
    ("day", "expected"),
    [(13, "current"), (15, "current"), (18, "current"), (19, "stale"), (20, "stale")],
)
def test_price_age_counts_weekdays_after_the_close(day, expected):
    assert price_status(FRIDAY, date(2026, 11, day)) == expected


@pytest.mark.parametrize("close", [None, date(2026, 11, 16)])
def test_absent_and_future_closes_are_missing(close):
    assert price_status(close, FRIDAY) == "missing"
