"""Replay unsaved rows through the cash, holdings, history and statement calculations."""

import csv
from collections import defaultdict
from datetime import date
from decimal import Decimal

import pytest

from app.config import BACKEND_DIR, IMPORT_MAX_ROWS
from app.models import CashTransfer, IncomePayment, Price, Security, Trade, User
from app.modules.cash import service as cash
from app.modules.cash.transfer_csv import parse_transfers
from app.modules.income.payment_csv import parse_payments
from app.schemas.holding import HoldingRead
from app.schemas.portfolio_history import PortfolioHistoryPoint
from app.services import holdings, portfolio_value, price_csv, statement, trade_csv
from app.services.csv_parsing import decode_csv, read_rows
from app.services.portfolio_history import build_portfolio_history
from app.services.total_return import build_total_return
from factories import buy, closes, make_security, sell
from jobs.seed_prices import MAX_ROWS, PRICE_HISTORY_FILE
from scripts.seed import SECURITIES

SAMPLES = BACKEND_DIR / "sample_data"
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

    for service in (statement, portfolio_value, holdings):
        monkeypatch.setattr(service, "market_today", lambda: end)
        monkeypatch.setattr(service, "active_splits", lambda *args: [])
        monkeypatch.setattr(service, "list_trades_oldest_first", lambda db, up_to: trades)
    for service in (statement, portfolio_value):
        monkeypatch.setattr(service, "currencies", lambda db: ["AUD"])
    by_security = defaultdict(Decimal)
    for payment in income:
        by_security[payment.security.id] += payment.amount
    monkeypatch.setattr(holdings, "income_by_security", lambda db, day: by_security)
    monkeypatch.setattr(holdings, "latest_price_pairs", lambda db, day, ids: (latest(db, day), {}))
    monkeypatch.setattr(statement, "latest_prices", latest)
    monkeypatch.setattr(
        portfolio_value, "list_prices_of_traded_securities", lambda db, **kwargs: prices
    )
    monkeypatch.setattr(cash.repository, "transfers_through", lambda db, day: transfers)
    monkeypatch.setattr(cash, "payments_through", lambda db, day: income)

    report = statement.build_statement(None, "AUD", start, end)
    series = portfolio_value.portfolio_value_history(None, "AUD", "inception")
    rows = [HoldingRead.from_holding(h) for h in holdings.list_holdings(None, include_closed=True)]
    history = PortfolioHistoryPoint.from_point(build_portfolio_history(trades, prices)[-1])
    assert report.first_shortfall_on is None and series.cash_incomplete_from is None
    assert report.closing.total == series.points[-1].total
    assert report.closing.holdings == history.market_value == sum(h.market_value or 0 for h in rows)
    assert history.cost_basis == sum(h.cost_basis for h in rows)
    assert history.unrealised_pnl == sum(h.unrealised_pnl or 0 for h in rows)
    assert report.income == sum(h.cash_income for h in rows)
    assert (
        report.pnl
        == series.investment_change
        == history.unrealised_pnl + sum(h.realised_pnl + h.cash_income for h in rows)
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


def funded_example():
    securities = {
        data["ticker"]: Security(id=i, currency="AUD", **data)
        for i, data in enumerate(SECURITIES, 1)
    }
    rows = read_rows(
        decode_csv(PRICE_HISTORY_FILE.read_bytes()), price_csv.REQUIRED_COLUMNS, MAX_ROWS
    )
    marks, errors = price_csv.validate_rows(rows, set(securities), END)
    assert not errors
    prices = [
        Price(
            security=securities[p.ticker],
            security_id=securities[p.ticker].id,
            price_date=p.price_date,
            close=p.close,
        )
        for p in marks
    ]
    rows = read_rows(
        decode_csv((SAMPLES / "funded_trades.csv").read_bytes()),
        trade_csv.REQUIRED_COLUMNS,
        IMPORT_MAX_ROWS,
    )
    fills, errors = trade_csv.validate_rows(rows, set(securities), END)
    assert not errors
    trades = [
        Trade(
            id=t.row_number,
            security=securities[t.ticker],
            security_id=securities[t.ticker].id,
            trade_date=t.trade_date,
            side=t.side,
            quantity=t.quantity,
            price=t.price,
            fees=t.fees,
        )
        for t in fills
    ]
    transfers = [
        CashTransfer(
            id=row.row_number, recorded_by=User(name="Operations"), **row.transfer.model_dump()
        )
        for row in parse_transfers((SAMPLES / "funded_cash.csv").read_bytes(), {"AUD"}, END)
    ]
    currencies = {ticker: s.currency for ticker, s in securities.items()}
    income = [
        IncomePayment(
            id=row.row_number,
            security=securities[row.payment.ticker],
            security_id=securities[row.payment.ticker].id,
            **row.payment.model_dump(exclude={"ticker", "currency"}),
        )
        for row in parse_payments((SAMPLES / "funded_income.csv").read_bytes(), currencies, END)
    ]
    return trades, prices, transfers, income


def test_funded_example_matches_the_broker_file_and_independent_returns(monkeypatch):
    trades, prices, transfers, income = funded_example()
    assert (len(transfers), len(trades), len(income)) == (2, 19, 19)
    assert len({(p.security_id, p.paid_on, p.kind, p.amount) for p in income}) == len(income)
    marks = {(p.security_id, p.price_date): p.close for p in prices}
    for trade in trades:
        close = marks[trade.security_id, trade.trade_date]
        assert abs(trade.price - close) <= close * Decimal("0.002")

    start = date(2025, 11, 13)
    report, series = reconcile(monkeypatch, trades, prices, transfers, income, start, END)
    assert report.deposits == Decimal("120000.00")
    assert report.purchases == Decimal("127690.80")
    assert report.sales == Decimal("12724.15")
    assert report.income == Decimal("3203.90")
    assert report.closing.cash == Decimal("8237.25")
    assert report.closing.holdings == Decimal("134736.98")
    assert report.closing.total == Decimal("142974.23")
    assert report.pnl == Decimal("22974.23")
    with (SAMPLES / "funded_positions.csv").open(encoding="utf-8", newline="") as file:
        broker = list(csv.DictReader(file))
    assert len(broker) == 9
    assert all(row["currency"] == "AUD" and row["as_of"] == END.isoformat() for row in broker)
    assert {row["ticker"]: Decimal(row["quantity"]) for row in broker} == {
        p.ticker: p.closing.quantity for p in report.positions if p.closing.quantity
    }

    # Independently calculated from the two dated deposits and the May and November marks.
    assert series.returns.start_date == start and series.returns.end_date == END
    may = next(p for p in series.points if p.date == date(2026, 5, 12))
    assert may.total == Decimal("125596.60") and may.deposits == Decimal("20000.00")
    assert series.returns.money_weighted.annualised == Decimal("0.20950093")
    assert series.returns.time_weighted.period_return == Decimal("0.20207017")
    history = build_portfolio_history(trades, prices)
    assert all(not p.unpriced and not p.carried_forward for p in history)
    payments = defaultdict(Decimal)
    for payment in income:
        payments[payment.paid_on] += payment.amount
    performance = build_total_return(history, payments, {}, currency="AUD")
    inception = performance.attribution["inception"]
    assert inception.cash_income == report.income
    assert round(inception.price_return, 8) == Decimal("0.16149085")
    assert round(inception.price_return + inception.income_contribution, 8) == Decimal("0.19421787")
