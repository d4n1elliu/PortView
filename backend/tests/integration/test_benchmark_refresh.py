from datetime import date
from decimal import Decimal

from sqlalchemy import select

from app.domain.pricing import DailyClose
from app.models import BenchmarkPrice, Price
from app.services.price_provider import closes_from_rows
from app.services.price_refresh import refresh_prices
from factories import closes, make_security

FIRST = date(2025, 3, 3)
SECOND = date(2026, 3, 2)
LAST = date(2026, 3, 3)


class Provider:
    def __init__(self, adjusted):
        self.adjusted = adjusted
        self.requests = {}

    def fetch_closes(self, ticker, start, end):
        self.requests[ticker] = start
        if ticker != "VAS":
            return [DailyClose(LAST, Decimal("45"))]
        return closes_from_rows(
            [(FIRST, 100), (SECOND, 102), (LAST, 101)], adjusted_through=end, adjusted=self.adjusted
        )


def series(db):
    return dict(db.execute(select(BenchmarkPrice.price_date, BenchmarkPrice.adjusted_close)).all())


def test_benchmark_is_one_snapshot_and_does_not_rewrite_old_ordinary_closes(db, save):
    vas, bhp = save(make_security("VAS"), make_security("BHP"))
    save(*closes(vas, {FIRST: "95", SECOND: "102"}), *closes(bhp, {SECOND: "40"}))
    first = Provider({FIRST: 90.123456, SECOND: 98, LAST: 101})
    assert refresh_prices(db, first, LAST).saved == 3
    assert first.requests["VAS"] <= FIRST < first.requests["BHP"]
    assert series(db) == {FIRST: Decimal("90.123456"), SECOND: 98, LAST: 101}
    assert db.scalar(select(Price.close).where(Price.price_date == FIRST)) == 95
    second = Provider({FIRST: 88, SECOND: float("nan"), LAST: 101})
    refresh_prices(db, second, LAST)
    assert series(db) == {FIRST: 88, LAST: 101}
    refresh_prices(db, Provider({}), LAST)
    assert series(db) == {FIRST: 88, LAST: 101}


def test_failed_benchmark_snapshot_rolls_back_without_stopping_other_tickers(db, save):
    save(make_security("VAS"), make_security("BHP"))
    refresh_prices(db, Provider({FIRST: 95, SECOND: 99, LAST: 100}), LAST)
    result = refresh_prices(db, Provider({FIRST: 1e13, LAST: 101}), LAST)
    assert result.failed == ["VAS"]
    assert result.saved == 1
    assert series(db) == {FIRST: 95, SECOND: 99, LAST: 100}
