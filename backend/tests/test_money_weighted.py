from datetime import date, timedelta
from decimal import Decimal

import pytest

from app.services.money_weighted import TOO_SHORT, UNRELIABLE, money_weighted_return

FIRST = date(2024, 1, 1)


def rate(*payments):
    return money_weighted_return(
        (FIRST + timedelta(days=days), Decimal(amount)) for days, amount in payments
    )


def test_matches_excel_xirr_for_irregularly_dated_flows():
    result = money_weighted_return(
        [
            (date(2008, 1, 1), Decimal("-10000")),
            (date(2008, 3, 1), Decimal("2750")),
            (date(2008, 10, 30), Decimal("4250")),
            (date(2009, 2, 15), Decimal("3250")),
            (date(2009, 4, 1), Decimal("2750")),
        ]
    )
    assert result.annualised == pytest.approx(Decimal("0.373362535"), abs=Decimal("0.00000001"))
    assert result.period_return > result.annualised


def test_short_period_uses_actual_days_without_projecting_a_year():
    result = rate((0, -1_000_000), (9, -75_000), (29, 1_100_000))
    assert round(result.period_return, 4) == Decimal("0.0238")
    assert result.annualised is None


@pytest.mark.parametrize("end, expected", [(121, "0.21"), (81, "-0.19"), (100, "0")])
def test_compounds_for_two_years_and_handles_losses_and_flat_returns(end, expected):
    result = rate((0, -100), (730, end))
    assert result.period_return == Decimal(expected)
    assert result.annualised == Decimal({121: "0.1", 81: "-0.1", 100: "0"}[end])


def test_uses_actual_leap_year_days_and_a_365_day_year():
    result = rate((0, -100), (366, 110))
    assert result.period_return == Decimal("0.1")
    assert result.annualised == round(Decimal("1.1") ** (Decimal(365) / 366) - 1, 8)


def test_same_day_netting_order_and_intervening_withdrawals():
    result = rate((730, 110), (365, 30), (0, -100), (365, -20))
    assert result.annualised == Decimal("0.1")
    assert result.period_return == Decimal("0.21")
    assert rate((0, -100), (50, 20), (60, -20), (365, 100)).annualised == 0


@pytest.mark.parametrize("payments", [[], [(0, -100), (0, 110)], [(0, -10), (3, 0)]])
def test_needs_two_nonzero_dated_flows(payments):
    result = rate(*payments)
    assert result.period_return is None and result.annualised is None
    assert result.reason == TOO_SHORT


@pytest.mark.parametrize(
    "payments",
    [
        [(0, -100), (365, 230), (730, -132)],
        [(0, -100), (365, 350), (730, -350), (1095, 100)],
        [(0, -100), (365, -30)],
        [(0, 10), (365, 100)],
        [(0, "-0.01"), (365, "99999999999999")],
    ],
)
def test_ambiguous_one_sided_or_extreme_flows_have_no_published_rate(payments):
    result = rate(*payments)
    assert result.reason == UNRELIABLE
    assert result.period_return is None and result.annualised is None
