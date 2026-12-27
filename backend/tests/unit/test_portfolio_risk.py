from datetime import date, timedelta
from decimal import Decimal

import pytest

from app.services.ledger_errors import InvalidEntry
from app.services.portfolio_risk import measure_risk, sparse_history

DAYS = [date(2026, 3, 12) + timedelta(days=i) for i in (0, 1, 4, 5, 6, 7, 8, 11)]


def metrics(*values, opening=100, sparse=False):
    return measure_risk(
        DAYS[: len(values)], list(map(Decimal, values)), opening=Decimal(opening), sparse=sparse
    )


def test_deepest_recovery_is_separate_from_current_drawdown():
    result, series = metrics(100, 120, 90, 114, 120, 150, 135)
    assert series == [0, 0, Decimal("-0.25"), Decimal("-0.05"), 0, 0, Decimal("-0.1")]
    assert result.peak_date == DAYS[1] and result.trough_date == DAYS[2]
    assert result.recovery_date == DAYS[4]
    assert result.recovery_days == 2 and result.duration_days == 5
    assert result.current_peak_date == DAYS[5] and result.current_drawdown_days == 1
    assert result.current_drawdown == Decimal("-0.1")
    assert result.max_drawdown == Decimal("-0.25")


def test_deeper_open_drawdown_replaces_recovery_and_uses_last_equal_peak():
    result, _ = metrics(100, 90, 100, 100, 80, 81, 70, 72)
    assert result.max_drawdown == Decimal("-0.30")
    assert result.peak_date == DAYS[3] and result.trough_date == DAYS[6]
    assert result.recovery_date is None and result.recovery_days is None
    assert result.duration_days == result.current_drawdown_days == 6


def test_volatility_is_annualised_sample_deviation_of_close_to_close_returns():
    result, _ = metrics(100, 110, 99)
    assert result.annualised_volatility == Decimal("2.244994")
    assert metrics(100, 110, 121)[0].annualised_volatility == 0
    assert metrics(100, 95)[0].annualised_volatility is None
    assert metrics(100, 110, 99, sparse=True)[0].annualised_volatility is None


def test_flat_history_has_no_fictitious_recovery():
    result, _ = metrics(100, 100, 100)
    assert result.current_drawdown == result.max_drawdown == result.annualised_volatility == 0
    assert result.peak_date is result.trough_date is result.recovery_date is None
    assert result.duration_days is None and result.current_drawdown_days == 0


def test_opening_loss_counts_but_never_treats_it_as_a_close_to_close_return():
    result, series = metrics(90, 99, 100)
    assert series[0] == Decimal("-0.10")
    assert result.peak_date == result.trough_date == DAYS[0]
    assert result.recovery_date == DAYS[2]
    assert metrics(90, 99, 100, opening=90)[0].max_drawdown == 0
    assert result.annualised_volatility == metrics(90, 99, 100, opening=90)[0].annualised_volatility


def test_total_loss_and_rounding_at_recovery():
    result, _ = metrics(100, 0, 0)
    assert result.max_drawdown == -1 and result.annualised_volatility is None
    assert metrics(100, 90, "99.99999999999999999999999999")[0].recovery_date == DAYS[2]
    with pytest.raises(InvalidEntry):
        metrics(100, -1)


def test_sparse_history_excludes_weekly_or_gapped_data():
    assert not sparse_history(DAYS)
    assert sparse_history(DAYS[::3])
    assert sparse_history([*DAYS, DAYS[-1] + timedelta(days=10)])
