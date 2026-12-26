from datetime import date
from decimal import Decimal

import pytest

from app.models import BenchmarkPrice, Role, StockSplit
from factories import buy, closes, make_security, make_user, sell, sign_in

PRICE = "/portfolio/performance"
TOTAL = PRICE + "?basis=total"
THU, FRI, SAT, SUN, MON, TUE, WED = (date(2026, 3, n) for n in range(12, 19))


@pytest.fixture
def client(db, save, client_with_session):
    save(make_user(Role.OPERATIONS))
    client = client_with_session(db)
    sign_in(client, Role.OPERATIONS)
    return client


@pytest.fixture
def stock(save):
    stock = make_security("BHP")
    save(stock, buy(stock, "100", "10", on=THU))
    return stock


def pay(client, day, amount, kind="dividend", ticker="BHP"):
    result = client.post(
        "/income",
        json={"paid_on": day.isoformat(), "ticker": ticker, "kind": kind, "amount": amount},
    )
    assert result.status_code == 201, result.text
    return result.json()["id"]


def returns(client):
    response = client.get(TOTAL)
    assert response.status_code == 200, response.text
    return response.json()


def test_record_void_and_replace_net_income_without_changing_price_return(client, stock, save):
    save(*closes(stock, {THU: "10", FRI: "9.5", MON: "10.45"}))
    original = client.get(PRICE).json()
    history = client.get("/portfolio/history").json()
    assert returns(client)["growth"] == original["growth"]
    first = pay(client, FRI, "30")
    pay(client, FRI, "20", "distribution")
    total = returns(client)
    assert [point["portfolio"] for point in total["growth"]] == ["1.000000", "1.000000", "1.100000"]
    assert total["attribution"]["inception"] == {
        "cash_income": "50.00",
        "price_return": "0.045000",
        "income_contribution": "0.055000",
    }
    assert total["periods"][-1]["portfolio_return"] == "0.100000"
    assert client.get(PRICE + "?basis=price").json() == original == client.get(PRICE).json()
    assert client.get("/portfolio/history").json() == history
    assert (
        client.post(f"/income/{first}/void", json={"reason": "Incorrect net amount"}).status_code
        == 204
    )
    assert returns(client)["periods"][-1]["portfolio_return"] == "0.067000"
    pay(client, FRI, "20")
    assert returns(client)["periods"][-1]["portfolio_return"] == "0.089000"


def test_weekend_payments_land_once_and_later_cash_waits_for_a_price(client, stock, save):
    save(*closes(stock, {THU: "10", FRI: "10", MON: "10"}))
    pay(client, SAT, "20")
    pay(client, SUN, "5", "distribution")
    pay(client, WED, "10")
    total = returns(client)
    assert [p["portfolio"] for p in total["growth"]] == ["1.000000", "1.000000", "1.025000"]
    assert total["pending_income"] == "10.00"
    assert total["currency"] == "AUD"
    save(*closes(stock, {WED: "10"}))
    total = returns(client)
    assert total["pending_income"] == "0.00"
    assert total["periods"][-1]["portfolio_return"] == "0.035250"


def test_payments_after_liquidation_use_exit_proceeds_without_compounding_each_other(
    client, stock, save
):
    save(
        sell(stock, "100", "11", on=FRI),
        *closes(stock, {THU: "10", FRI: "11", MON: "12", TUE: "8", WED: "13"}),
    )
    pay(client, MON, "20")
    pay(client, TUE, "30", "distribution")
    assert [p["portfolio"] for p in returns(client)["growth"]] == [
        "1.000000",
        "1.100000",
        "1.120000",
        "1.150000",
        "1.150000",
    ]
    assert client.get("/holdings").json() == []
    assert client.get(PRICE).json()["periods"][-1]["portfolio_return"] == "0.100000"


def test_splits_and_buys_never_scale_an_income_payment(client, stock, save):
    save(
        StockSplit(security=stock, effective_date=FRI, new_units=2, old_units=1, recorded_by_id=1),
        buy(stock, "100", "5", on=FRI),
        sell(stock, "100", "5", on=MON),
        *closes(stock, {THU: "10", FRI: "5", MON: "5"}),
    )
    pay(client, FRI, "10")
    pay(client, MON, "15", "distribution")
    total = returns(client)
    assert total["attribution"]["inception"]["cash_income"] == "25.00"
    assert total["periods"][-1]["portfolio_return"] == "0.020100"
    assert client.get(PRICE).json()["periods"][-1]["portfolio_return"] == "0.000000"


def test_benchmark_never_substitutes_a_price_return_or_uses_a_partial_series(client, stock, save):
    vas = save(make_security("VAS"))
    save(
        *closes(stock, {THU: "10", FRI: "10", MON: "10"}),
        *closes(vas, {THU: "100", FRI: "99", MON: "102"}),
    )
    assert client.get(PRICE).json()["periods"][-1]["benchmark_return"] == "0.020000"
    assert returns(client)["benchmark"] is None

    def adjusted(day, value):
        return BenchmarkPrice(security_id=vas.id, price_date=day, adjusted_close=Decimal(value))

    save(adjusted(THU, "100"), adjusted(MON, "104"))
    partial = returns(client)
    assert partial["periods"][-1]["benchmark_return"] is None
    save(adjusted(FRI, "101"))
    total = returns(client)
    assert total["benchmark"] == "VAS"
    assert total["periods"][-1]["benchmark_return"] == "0.040000"
    assert [p["benchmark"] for p in total["growth"]] == ["1.000000", "1.010000", "1.040000"]


def test_income_outside_history_or_without_security_prices_is_disclosed(client, stock, save):
    other = make_security("TLS")
    save(other, buy(other, "5", "12", on=THU), *closes(stock, {FRI: "10", MON: "10"}))
    pay(client, THU, "12")
    pay(client, FRI, "8", ticker="TLS")
    result = returns(client)
    assert result["excluded_income"] == "20.00"
    assert result["attribution"]["inception"]["cash_income"] == "0.00"
    assert result["periods"][-1]["portfolio_return"] == "0.000000"


def test_single_currency_is_required(client, stock, save):
    other = make_security("ABC")
    other.currency = "USD"
    save(other, buy(other, "1", "20", on=THU))
    assert client.get(TOTAL).status_code == 422


def test_empty_history_and_unknown_basis(client):
    assert client.get(PRICE + "?basis=unknown").status_code == 422
    result = returns(client)
    assert not result["growth"] and result["attribution"] == {}
    assert all(p["portfolio_return"] is None for p in result["periods"])


def test_period_excludes_start_date_payment_and_uses_only_matching_benchmark_dates(
    client, stock, save
):
    end = date(2026, 4, 13)
    save(*closes(stock, {THU: "10", FRI: "10", MON: "10", end: "10"}))
    vas = save(make_security("VAS"))
    for day, amount in ((FRI, 100), (MON, 110), (end, 121)):
        save(BenchmarkPrice(security_id=vas.id, price_date=day, adjusted_close=amount))
    pay(client, FRI, "50")
    pay(client, MON, "20")
    total = returns(client)
    assert total["periods"][0]["portfolio_return"] == "0.020000"
    assert total["periods"][0]["benchmark_return"] == "0.210000"
    assert total["periods"][-1]["benchmark_return"] is None
    assert total["attribution"]["1m"]["cash_income"] == "20.00"
    assert total["attribution"]["inception"]["cash_income"] == "70.00"
    assert "1y" not in total["attribution"]
