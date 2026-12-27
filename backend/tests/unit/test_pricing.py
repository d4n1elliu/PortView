from datetime import date

import pytest

from app.domain.pricing import price_status

FRIDAY = date(2026, 11, 13)


@pytest.mark.parametrize(
    ("day", "expected"),
    [(13, "current"), (15, "current"), (18, "current"), (19, "stale"), (20, "stale")],
)
def test_price_age_counts_weekdays_after_the_close(day, expected):
    assert price_status(FRIDAY, date(2026, 11, day)) == expected


@pytest.mark.parametrize("close", [None, date(2026, 11, 16)])
def test_absent_and_future_closes_are_missing(close):
    assert price_status(close, FRIDAY) == "missing"
