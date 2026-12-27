from datetime import UTC, date, datetime, timedelta

from app.services.report_schedule import next_delivery, report_period

START = date(2026, 3, 16)
END = date(2026, 3, 22)
DUE = datetime(2026, 3, 22, 21, tzinfo=UTC)


def test_schedule_uses_market_calendar_across_daylight_saving_and_year_boundaries():
    assert report_period("weekly", DUE) == (START, END)
    assert next_delivery("weekly", DUE - timedelta(minutes=1)) == DUE + timedelta(days=7)
    assert next_delivery("weekly", datetime(2026, 4, 3, tzinfo=UTC)) == datetime(
        2026, 4, 5, 22, tzinfo=UTC
    )
    january = next_delivery("monthly", datetime(2026, 12, 31, 12, tzinfo=UTC))
    assert january == datetime(2026, 12, 31, 21, tzinfo=UTC)
    assert report_period("monthly", january) == (date(2026, 12, 1), date(2026, 12, 31))
    assert report_period("monthly", datetime(2024, 2, 29, 21, tzinfo=UTC)) == (
        date(2024, 2, 1),
        date(2024, 2, 29),
    )
