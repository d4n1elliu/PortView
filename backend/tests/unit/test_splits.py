from datetime import date
from decimal import Decimal

import pytest

from app.models import StockSplit
from app.services.holdings import build_holdings
from app.services.ledger_errors import InvalidEntry
from app.services.portfolio_history import build_portfolio_history
from app.services.positions import calculate_position
from app.services.splits import price_in_units, split_units
from factories import buy, closes, make_security, sell

BEFORE, EX_DATE, AFTER = (date(2026, 3, day) for day in (16, 17, 18))


def split(security, new=2, old=1, day=EX_DATE):
    return StockSplit(security=security, effective_date=day, new_units=new, old_units=old)


def test_split_precedes_same_day_executions_and_preserves_fees_and_realised_gains():
    stock = make_security("BHP")
    trades = [
        buy(stock, "100", "39", "100", BEFORE),
        sell(stock, "20", "50", on=BEFORE),
        sell(stock, "60", "25", on=EX_DATE),
        buy(stock, "10", "20", on=EX_DATE),
    ]
    actions = [split(stock, 1, 5, AFTER), split(stock)]
    position = calculate_position(trades, actions)
    assert position.quantity == 22
    assert position.average_cost == 100
    assert position.cost_basis == 2200
    assert position.realised_pnl == 500
    assert position.oversold_quantity == 0
    assert trades[0].quantity == 100


def test_fractional_posting_survives_split_partial_sales_and_the_last_sale():
    stock = make_security("BHP")
    trades = [
        buy(stock, "1", "10.005", on=BEFORE),
        sell(stock, "1", "4.004", on=EX_DATE),
        sell(stock, "1", "4.004", on=AFTER),
    ]
    actions = [split(stock, new=3)]
    remaining = calculate_position(trades, actions)
    assert remaining.reported_cost_basis == Decimal("3.34")
    assert remaining.reported_realised_pnl == Decimal("1.33")
    assert remaining.trade_cash == Decimal("-2.01")
    closed = calculate_position([*trades, sell(stock, "1", "4.004", on=AFTER)], actions)
    assert closed.reported_cost_basis == 0
    assert closed.reported_realised_pnl == closed.trade_cash == Decimal("1.99")


@pytest.mark.parametrize(
    "stored,through,legacy",
    [("50", None, None), ("25", None, BEFORE), ("50", BEFORE, BEFORE), ("25", AFTER, None)],
)
def test_split_is_neutral_for_history_and_carried_prices(stored, through, legacy):
    stock = make_security("BHP")
    other = make_security("CBA")
    trades = [buy(stock, "100", "40"), buy(other, "1", "10")]
    action = split(stock)
    action.legacy_adjusted_from = legacy
    first, last = closes(stock, {BEFORE: stored, AFTER: "25"})
    first.adjusted_through = through
    prices = [first, last, *closes(other, {BEFORE: "10", EX_DATE: "10"})]
    points = build_portfolio_history(trades, prices, [action])
    assert [point.market_value for point in points] == [5010] * 3
    assert [point.cost_basis for point in points] == [4010] * 3
    assert [point.net_flow for point in points] == [4010, 0, 0]
    for day, units, price in ((BEFORE, 100, 50), (EX_DATE, 200, 25)):
        holding = build_holdings(trades, False, {"BHP": first}, as_of=day, splits=[action])[0]
        assert holding.position.quantity == units
        assert holding.valuation.last_price == price
        assert holding.valuation.market_value == 5000
        assert holding.valuation.price_date == BEFORE
    assert first.close == Decimal(stored)


@pytest.mark.parametrize("stored,through", [("50", None), ("25", EX_DATE)])
def test_day_change_uses_the_same_units_for_both_closes(stored, through):
    stock = make_security("BHP")
    first, last = closes(stock, {BEFORE: stored, EX_DATE: "26"})
    first.adjusted_through = through
    holding = build_holdings(
        [buy(stock, "10", "45", on=BEFORE)],
        False,
        {"BHP": last},
        previous_prices={"BHP": first},
        as_of=EX_DATE,
        splits=[split(stock)],
    )[0]
    assert holding.day_change == Decimal("0.04")
    assert holding.previous_price_date == BEFORE


def test_price_can_already_reflect_only_the_first_of_two_splits():
    stock = make_security("BHP")
    (close,) = closes(stock, {BEFORE: "25"})
    close.adjusted_through = EX_DATE
    actions = [split(stock), split(stock, 1, 4, AFTER)]
    assert [price_in_units(close, day, actions) for day in (BEFORE, EX_DATE, AFTER)] == [
        50,
        25,
        100,
    ]


def test_consolidation_never_discards_a_fraction():
    stock = make_security("BHP")
    assert split_units(Decimal("0.000003"), split(stock, 1, 3)) == Decimal("0.000001")
    with pytest.raises(InvalidEntry, match="six decimal"):
        split_units(Decimal(1), split(stock, 1, 3))
    with pytest.raises(InvalidEntry, match="range"):
        split_units(Decimal("500000000000"), split(stock))
