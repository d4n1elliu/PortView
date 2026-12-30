"""Replay unsaved rows through the cash, holdings, history and statement calculations."""

from datetime import date
from decimal import Decimal

import pytest

from app.models import CashTransfer, IncomePayment, User
from app.modules.cash import service as cash
from app.schemas.holding import HoldingRead
from app.schemas.portfolio_history import PortfolioHistoryPoint
from app.services import portfolio_value, statement
from app.services.holdings import build_holdings
from app.services.portfolio_history import build_portfolio_history
from factories import buy, closes, make_security, sell

START = date(2026, 11, 11)
TRADED = date(2026, 11, 12)
END = date(2026, 11, 13)


def deposit(day, amount):
    return CashTransfer(
        id=1,
        kind="deposit",
        effective_date=day,
        currency="AUD",
        amount=Decimal(amount),
        reference="Opening cash",
        recorded_by=User(name="Operations"),
    )


def reconcile(monkeypatch, trades, prices, transfers, income, start, end):
    """Substitute only the clock and database reads. Use the same period for all reports."""

    def latest(db, up_to):
        return {p.security.ticker: p for p in prices if p.price_date <= up_to}

    for service in (statement, portfolio_value):
        monkeypatch.setattr(service, "market_today", lambda: end)
        monkeypatch.setattr(service, "currencies", lambda db: ["AUD"])
        monkeypatch.setattr(service, "active_splits", lambda *args: [])
        monkeypatch.setattr(service, "list_trades_oldest_first", lambda db, up_to: trades)
    monkeypatch.setattr(statement, "latest_prices", latest)
    monkeypatch.setattr(
        portfolio_value, "list_prices_of_traded_securities", lambda db, **kwargs: prices
    )
    monkeypatch.setattr(cash.repository, "transfers_through", lambda db, day: transfers)
    monkeypatch.setattr(cash, "payments_through", lambda db, day: income)

    report = statement.build_statement(None, "AUD", start, end)
    series = portfolio_value.portfolio_value_history(None, "AUD", "inception")
    holdings = [
        HoldingRead.from_holding(h)
        for h in build_holdings(trades, include_closed=True, prices=latest(None, end), as_of=end)
    ]
    history = PortfolioHistoryPoint.from_point(build_portfolio_history(trades, prices)[-1])
    assert report.first_shortfall_on is None and series.cash_incomplete_from is None
    assert report.closing.total == series.points[-1].total
    assert (
        report.closing.holdings
        == history.market_value
        == sum(h.market_value or 0 for h in holdings)
    )
    assert history.cost_basis == sum(h.cost_basis for h in holdings)
    assert history.unrealised_pnl == sum(h.unrealised_pnl or 0 for h in holdings)
    assert (
        report.pnl
        == series.investment_change
        == (history.unrealised_pnl + sum(h.realised_pnl for h in holdings) + report.income)
    )
    return report, series


@pytest.mark.parametrize(
    ("units", "price", "close", "expected"),
    [
        ("1", "10.004", "10.006", "0.01"),
        ("1", "10.005", "10.004", "-0.01"),
        ("1", "10.005", "10.005", "0.00"),
        ("0.123456", "41.85", "42.75", "0.11"),
    ],
)
def test_fractional_cost_and_mark_use_posted_cents(monkeypatch, units, price, close, expected):
    stock = make_security("BHP")
    trade = buy(stock, units, price, on=TRADED)
    trade.id = 1
    report, _ = reconcile(
        monkeypatch,
        [trade],
        closes(stock, {END: close}),
        [deposit(START, "100.00")],
        [],
        START,
        END,
    )
    assert report.pnl == Decimal(expected)


def test_round_each_trade_and_holding_before_adding_fees_sales_and_income(monkeypatch):
    a, b, c = make_security("BHP"), make_security("CBA"), make_security("CSL")
    a.id, b.id, c.id = 1, 2, 3
    trades = [
        buy(a, "1", "10.005", fees="0.10", on=TRADED),
        buy(a, "1", "10.005", on=TRADED),
        buy(b, "1", "10.004", on=TRADED),
        buy(c, "1", "10.004", on=TRADED),
        sell(a, "1", "11.006", fees="0.20", on=END),
        sell(c, "1", "10.006", on=END),
    ]
    for i, trade in enumerate(trades, 1):
        trade.id = i
        trade.security_id = trade.security.id
    prices = [p for stock in (a, b, c) for p in closes(stock, {TRADED: "10", END: "11.005"})]
    payment = IncomePayment(id=1, security=c, kind="dividend", paid_on=END, amount=Decimal("0.50"))
    report, _ = reconcile(
        monkeypatch, trades, prices, [deposit(START, "100.00")], [payment], START, END
    )
    assert report.purchases == Decimal("40.12")
    assert report.sales == Decimal("20.82")
    assert report.closing.holdings == Decimal("22.02")
    assert report.pnl == Decimal("3.22")
