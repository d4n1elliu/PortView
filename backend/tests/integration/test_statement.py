import csv
from datetime import date, timedelta
from decimal import Decimal
from io import StringIO

import pytest

from app.models import CashTransfer, IncomePayment, Role, StockSplit
from app.modules.cash.service import cash_history
from app.services.market_time import market_today
from app.services.trades import list_trades_oldest_first
from factories import buy, closes, make_security, make_user, sell, sign_in

PATH = "/portfolio/statement"
EXPORT = PATH + "/positions.csv"
OPEN, FIRST, LAST, AFTER = (date(2026, 3, n) for n in (16, 17, 18, 19))
PERIOD = {"date_from": str(FIRST), "date_to": str(LAST), "currency": "AUD"}


@pytest.fixture
def client(db, save, client_with_session):
    save(make_user(Role.OPERATIONS))
    client = client_with_session(db)
    sign_in(client, Role.OPERATIONS)
    return client


def transfer(day, amount, currency="AUD", kind="deposit"):
    return CashTransfer(
        effective_date=day,
        amount=Decimal(amount),
        currency=currency,
        kind=kind,
        recorded_by_id=1,
        reference="Private funding reference",
    )


def payment(stock, day, amount):
    return IncomePayment(
        security=stock,
        paid_on=day,
        kind="dividend",
        amount=Decimal(amount),
        recorded_by_id=1,
    )


def read(client, **params):
    response = client.get(PATH, params=PERIOD | params)
    assert response.status_code == 200, response.text
    assert response.headers["cache-control"] == "no-store"
    assert "Private funding" not in response.text and "Test operations" not in response.text
    return response.json()


def test_statement_reconciles_portfolio_value_without_counting_transfers_as_profit(client, save):
    a, b = make_security("AAA"), make_security("BBB")
    save(
        a,
        b,
        transfer(OPEN, "1000"),
        transfer(FIRST, "200"),
        transfer(LAST, "40", kind="withdrawal"),
        buy(a, "10", "10", on=OPEN),
        sell(a, "10", "14", "2", on=FIRST),
        buy(b, "4", "20", "1", on=LAST),
        payment(a, LAST, "5"),
        *closes(a, {OPEN: "12"}),
        *closes(b, {LAST: "25", AFTER: "50"}),
        transfer(AFTER, "500"),
        payment(b, AFTER, "9"),
        sell(b, "4", "50", on=AFTER),
    )
    data = read(client)
    assert data["opening"] == {
        "as_of": str(OPEN),
        "holdings": "120.00",
        "cash": "900.00",
        "total": "1020.00",
    }
    assert data["closing"] == {
        "as_of": str(LAST),
        "holdings": "100.00",
        "cash": "1122.00",
        "total": "1222.00",
    }
    assert data["pnl"] == "42.00" and data["sales"] == "138.00" and data["purchases"] == "81.00"
    assert (
        data["income"] == "5.00" and data["deposits"] == "200.00" and data["withdrawals"] == "40.00"
    )
    sold, held = data["positions"]
    assert sold["pnl"] == "23.00" and sold["closing"]["value"] == "0.00"
    assert held["pnl"] == "19.00" and held["closing"]["price_date"] == str(LAST)
    assert held["trade_cash"] == "-81.00"
    assert Decimal(data["opening"]["total"]) + Decimal(data["deposits"]) - Decimal(
        data["withdrawals"]
    ) + Decimal(data["pnl"]) == Decimal(data["closing"]["total"])


def test_preloaded_cash_history_respects_the_cutoff_and_matches_a_fresh_read(db, client, save):
    stock = make_security("AAA")
    save(
        stock,
        transfer(OPEN, "100"),
        buy(stock, "3", "10", on=OPEN),
        sell(stock, "2", "15", on=AFTER),
    )
    trades = list_trades_oldest_first(db, up_to=AFTER)
    assert cash_history(db, LAST, trades=trades, splits=[]) == cash_history(db, LAST)
    assert read(client)["closing"]["cash"] == "70.00"


def test_currency_selection_and_single_day_cash_only_period(client, save):
    stock = make_security("AAA")
    save(
        stock, transfer(OPEN, "400"), transfer(FIRST, "500", "USD"), buy(stock, "1", "10", on=FIRST)
    )
    data = read(client, currency="USD", date_to=str(FIRST))
    assert data["currencies"] == ["AUD", "USD"]
    assert data["opening"]["total"] == "0.00" and data["closing"]["total"] == "500.00"
    assert data["pnl"] == "0.00" and data["positions"] == [] and data["has_history"]


def test_split_adjusted_carried_price_and_stale_close(client, save):
    stock = make_security("BHP")
    save(
        stock,
        transfer(OPEN, "100"),
        buy(stock, "3", "10", on=OPEN),
        *closes(stock, {OPEN: "10"}),
        StockSplit(
            security=stock, effective_date=FIRST, new_units=1, old_units=2, recorded_by_id=1
        ),
    )
    data = read(client, date_to="2026-03-27")
    first = data["positions"][0]
    assert first["opening"]["quantity"] == "3.000000" and first["closing"]["quantity"] == "1.500000"
    assert first["opening"]["price_status"] == "current"
    assert first["closing"]["price_status"] == "stale" and first["closing"]["price"] == "20.000000"
    assert data["pnl"] == "0.00" and data["closing"]["total"] == "100.00"


def test_missing_price_at_either_boundary_withholds_only_affected_values(client, save):
    stock = make_security("AAA")
    save(stock, transfer(OPEN, "100"), buy(stock, "1", "10", on=OPEN))
    data = read(client)
    assert data["positions"][0]["closing"]["price_status"] == "missing"
    assert data["closing"]["cash"] == "90.00" and data["closing"]["holdings"] is None
    assert data["closing"]["total"] is None and data["pnl"] is None
    save(*closes(stock, {LAST: "12"}))
    data = read(client)
    assert data["opening"]["total"] is None and data["closing"]["total"] == "102.00"
    assert data["positions"][0]["pnl"] is None and data["pnl"] is None


def test_late_funding_does_not_hide_a_shortfall_or_invalidate_priced_gains(client, save):
    stock = make_security("AAA")
    save(
        stock, buy(stock, "2", "10", on=FIRST), *closes(stock, {LAST: "12"}), transfer(LAST, "100")
    )
    data = read(client)
    assert data["first_shortfall_on"] == str(FIRST) and data["opening"]["total"] == "0.00"
    assert data["closing"]["cash"] is None and data["closing"]["total"] is None
    assert data["pnl"] == "4.00"
    assert read(client, date_from=str(LAST))["opening"]["cash"] is None


def test_oversold_position_hides_sale_and_unreliable_totals(client, save):
    stock = make_security("AAA")
    save(
        stock,
        transfer(OPEN, "200"),
        buy(stock, "1", "10", on=OPEN),
        sell(stock, "2", "12", on=FIRST),
        *closes(stock, {OPEN: "10"}),
    )
    data = read(client)
    assert data["positions"][0]["oversold"] and data["sales"] is None and data["pnl"] is None
    assert data["closing"]["total"] is None and data["opening"]["total"] == "200.00"


def test_same_day_round_trip_and_late_income_survive_a_full_exit(client, save):
    stock = make_security("AAA")
    save(
        stock,
        transfer(OPEN, "100"),
        buy(stock, "1", "10", on=FIRST),
        sell(stock, "1", "13", on=FIRST),
        payment(stock, LAST, "2"),
    )
    assert read(client, date_to=str(FIRST))["positions"][0]["pnl"] == "3.00"
    assert read(client, date_from=str(LAST))["positions"][0]["pnl"] == "2.00"
    assert read(client, date_from=str(AFTER), date_to=str(AFTER))["positions"] == []


def test_csv_matches_preview_and_rejects_changes(client, save):
    stock = make_security("ABC")
    stock.name = '=HYPERLINK("example")'
    stock.sector = "Materials, metals"
    save(stock, transfer(OPEN, "100"), buy(stock, "1", "10", on=FIRST), *closes(stock, {LAST: "8"}))
    preview = read(client)
    params = PERIOD | {"version": preview["version"]}
    response = client.get(EXPORT, params=params)
    assert response.status_code == 200 and response.headers["content-type"].startswith("text/csv")
    assert (
        "portview-positions-AUD-2026-03-17-2026-03-18.csv"
        in response.headers["content-disposition"]
    )
    assert "Private funding" not in response.text and "Test operations" not in response.text
    (row,) = list(csv.DictReader(StringIO(response.text)))
    assert row["name"] == "'" + stock.name and row["sector"] == "Materials, metals"
    assert (
        row["net_trade_cash"] == "-10.00"
        and row["period_pnl"] == "-2.00"
        and row["closing_price_status"] == "current"
    )
    save(payment(stock, LAST, "1"))
    assert client.get(EXPORT, params=params).status_code == 409
    assert read(client)["positions"][0]["pnl"] == "-1.00"


@pytest.mark.parametrize("role", [Role.PORTFOLIO_MANAGER, Role.ANALYST])
def test_access_and_default_dates(role, db, save, client_with_session):
    save(make_user(role))
    client = client_with_session(db)
    assert client.get(PATH).status_code == 401
    assert client.get(EXPORT).status_code == 401
    sign_in(client, role)
    data = client.get(PATH).json()
    assert data["date_to"] == str(market_today()) and data["date_from"] == str(
        market_today().replace(day=1)
    )
    assert data["has_history"] is False
    response = client.get(EXPORT, params={"version": data["version"]})
    assert response.status_code == (403 if role == Role.ANALYST else 200)


def test_invalid_statement_filters(client):
    for params in (
        {"currency": "XYZ"},
        {"currency": "aud"},
        {"date_to": str(OPEN)},
        {"date_from": "0001-01-01"},
        {"date_to": str(market_today() + timedelta(days=1))},
    ):
        assert client.get(PATH, params=PERIOD | params).status_code == 422
    assert client.get(EXPORT, params=PERIOD).status_code == 422
