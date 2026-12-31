from datetime import UTC, datetime, timedelta
from decimal import Decimal

import pytest

from app.models import CashTransfer, Role, StockSplit
from factories import MARKET_DAY as TODAY
from factories import buy, closes, make_security, make_user, sell, sign_in

pytestmark = pytest.mark.usefixtures("fixed_market_day")

PATH = "/portfolio/data-quality"
START = TODAY - timedelta(days=14)
NEXT = START + timedelta(days=1)


@pytest.fixture
def client(db, save, client_with_session):
    save(make_user(Role.OPERATIONS))
    client = client_with_session(db)
    sign_in(client, Role.OPERATIONS)
    return client


def deposit(amount="1000", day=START, currency="AUD"):
    return CashTransfer(
        kind="deposit",
        reference="Private broker reference",
        amount=Decimal(amount),
        currency=currency,
        effective_date=day,
        recorded_by_id=1,
    )


def report(client):
    response = client.get(PATH)
    assert response.status_code == 200, response.text
    assert response.headers["cache-control"] == "no-store"
    assert "Private broker reference" not in response.text
    return response.json()


def test_checks_are_private_and_read_only(db, save, client_with_session):
    save(make_user(Role.ANALYST), make_security("BHP"))
    client = client_with_session(db)
    assert client.get(PATH).status_code == 401
    sign_in(client, Role.ANALYST)
    assert report(client) == {
        "as_of": str(TODAY),
        "currencies": [],
        "trade_count": 0,
        "open_positions": 0,
        "issues": [],
    }
    save(deposit())
    assert report(client)["currencies"] == ["AUD"]
    assert client.get("/trades/events").json()["total"] == 0


def test_first_and_lowest_closes_are_per_currency_and_clear_after_correction(client, save):
    stock = make_security("BHP")
    save(
        stock,
        deposit("1000", currency="USD"),
        buy(stock, "3", "10", "0.50", START),
        sell(stock, "1", "10", on=START),
        buy(stock, "5", "20", on=NEXT),
        sell(stock, "4", "20", on=NEXT),
        deposit("50", TODAY),
        *closes(stock, {TODAY: "20"}),
    )
    data = report(client)
    assert data["currencies"] == ["AUD", "USD"]
    assert data["issues"] == [
        {
            "kind": "cash_shortfall",
            "currency": "AUD",
            "first_shortfall_on": str(START),
            "first_balance": "-20.50",
            "lowest_on": str(NEXT),
            "lowest_balance": "-40.50",
            "current_balance": "9.50",
        }
    ]
    assert client.get("/trades/events").json()["total"] == 0
    correction = {
        "kind": "deposit",
        "currency": "AUD",
        "effective_date": str(START),
        "amount": "45",
    }
    assert client.post("/cash", json=correction).status_code == 201
    assert report(client)["issues"] == []
    assert client.get("/trades/events").json()["total"] == 1


def test_missing_funding_is_distinct_from_intraday_negative_cash(client, save):
    stock = make_security("BHP")
    save(stock, buy(stock, "1", "20", on=START), sell(stock, "1", "25", on=START))
    assert report(client)["issues"] == [
        {"kind": "missing_deposit", "currency": "AUD", "first_trade_on": str(START)}
    ]
    save(deposit("5"))
    assert report(client)["issues"] == []


def test_oversales_use_split_units_and_execution_order_even_for_closed_positions(client, save):
    stock = make_security("BHP")
    save(
        stock,
        deposit(),
        buy(stock, "3", "20", on=START),
        StockSplit(security=stock, effective_date=NEXT, new_units=2, old_units=1, recorded_by_id=1),
        *(buy(stock, "0.04", "10", on=NEXT) for _ in range(25)),
    )
    first = sell(stock, "7.25", "10", on=NEXT)
    save(
        first,
        buy(stock, "1", "10", on=NEXT),
        sell(stock, "2", "10", on=NEXT),
    )
    data = report(client)
    assert data["trade_count"] == 29 and data["open_positions"] == 0
    (issue,) = data["issues"]
    assert issue["kind"] == "oversold" and issue["ticker"] == "BHP"
    assert issue["trade_id"] == first.id and issue["trade_date"] == str(NEXT)
    assert issue["day_trade_number"] == 26
    assert Decimal(issue["available"]) == 7
    assert Decimal(issue["quantity"]) == Decimal("7.25")
    assert Decimal(issue["excess"]) == Decimal("0.25")
    assert issue["affected_sales"] == 2


def test_only_active_trades_and_prices_through_today_count(client, save):
    bhp, cba, other = make_security("BHP"), make_security("CBA"), make_security("XYZ")
    cba.currency = "USD"
    future = TODAY + timedelta(days=1)
    void = sell(other, "20", "10", on=START)
    void.voided_at = datetime.now(UTC)
    save(
        bhp,
        cba,
        other,
        deposit(),
        deposit(currency="USD"),
        void,
        buy(bhp, "2", "40", on=START),
        buy(cba, "1", "25", on=NEXT),
        buy(other, "1", "25", on=future),
        *closes(bhp, {START: "50"}),
        *closes(cba, {future: "22"}),
    )
    data = report(client)
    assert data["trade_count"] == data["open_positions"] == 2
    assert [(i["kind"], i["ticker"], i["currency"], i["price_date"]) for i in data["issues"]] == [
        ("stale_price", "BHP", "AUD", str(START)),
        ("missing_price", "CBA", "USD", None),
    ]
    save(*closes(bhp, {TODAY: "50"}), *closes(cba, {TODAY: "22"}))
    assert report(client)["issues"] == []


def test_rolled_back_import_removes_both_cash_and_price_issues(client, save):
    save(make_security("BHP"))
    csv = f"trade_date,ticker,side,quantity,price,fees\n{START},BHP,BUY,10,20,1"
    assert (
        client.post("/trades/import", files={"file": ("test.csv", csv, "text/csv")}).status_code
        == 201
    )
    assert [i["kind"] for i in report(client)["issues"]] == ["cash_shortfall", "missing_price"]
    batch = client.get("/trades/imports").json()["items"][0]
    reason = {"reason": "Wrong file", "revision": batch["revision"]}
    assert client.post(f"/trades/imports/{batch['id']}/rollback", json=reason).is_success
    assert report(client)["issues"] == []
    assert report(client)["trade_count"] == 0
