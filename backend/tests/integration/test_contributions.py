from datetime import date, timedelta
from decimal import Decimal

import pytest

from app.models import Role, StockSplit
from factories import buy, closes, make_security, make_user, sell, sign_in

PATH = "/portfolio/contributions"
D1, D2, D3, D4 = [date(2026, 2, day) for day in range(2, 6)]


@pytest.fixture
def client(db, save, client_with_session):
    save(make_user(Role.OPERATIONS))
    client = client_with_session(db)
    sign_in(client, Role.OPERATIONS)
    return client


def report(client, basis="price", period="inception"):
    response = client.get(PATH, params={"basis": basis, "period": period})
    assert response.status_code == 200, response.text
    result = response.json()
    assert result["basis"] == basis and result["period"] == period
    performance = client.get("/portfolio/performance", params={"basis": basis}).json()
    selected = next(p for p in performance["periods"] if p["period"] == period)
    assert result["portfolio_return"] == selected["portfolio_return"]
    assert result["start_date"] == selected["start_date"]
    assert result["as_of"] == performance["as_of"]
    if selected["portfolio_return"] is not None:
        for group in ("holdings", "sectors"):
            total = sum(Decimal(row["contribution"]) for row in result[group])
            assert abs(total - Decimal(selected["portfolio_return"])) <= Decimal("0.000002")
    return result


def payment(client, ticker, day, amount):
    result = client.post(
        "/income",
        json={"paid_on": str(day), "ticker": ticker, "kind": "dividend", "amount": amount},
    )
    assert result.status_code == 201, result.text
    return result.json()["id"]


def test_auth_validation_and_empty_history(db, save, client_with_session):
    save(make_user(Role.ANALYST))
    client = client_with_session(db)
    assert client.get(PATH).status_code == 401
    sign_in(client, Role.ANALYST)
    assert client.get(PATH, params={"period": "5y"}).status_code == 422
    assert client.get(PATH, params={"basis": "cash"}).status_code == 422
    empty = report(client, "total")
    assert empty["holdings"] == empty["sectors"] == []
    assert empty["portfolio_return"] is None and empty["currency"] is None


def test_first_day_gains_include_fees_and_sector_totals_are_signed(client, save):
    a, b, c = make_security("AAA"), make_security("BBB"), make_security("CCC", "Banks")
    for stock, cost, fee, close in [
        (a, "39", "1", "45"),
        (b, "40", "0", "37"),
        (c, "20", "0", "19"),
    ]:
        save(stock, buy(stock, "1", cost, fee, on=D1), *closes(stock, {D1: close}))
    result = report(client)
    assert result["currency"] == "AUD" and result["portfolio_return"] == "0.010000"
    assert [(row["ticker"], row["contribution"]) for row in result["holdings"]] == [
        ("AAA", "0.050000"),
        ("CCC", "-0.010000"),
        ("BBB", "-0.030000"),
    ]
    assert result["sectors"] == [
        {"sector": "Materials", "contribution": "0.020000", "cash_income": None},
        {"sector": "Banks", "contribution": "-0.010000", "cash_income": None},
    ]
    assert report(client, period="1m")["holdings"] == []


def test_new_capital_and_sale_proceeds_are_neutral_and_closed_positions_remain(client, save):
    a, b = make_security("AAA"), make_security("BBB")
    save(
        a,
        b,
        buy(a, "1", "100", on=D1),
        buy(b, "1", "110", on=D2),
        sell(a, "1", "101", "1", on=D3),
        *closes(a, {D1: "100", D2: "110", D3: "99"}),
        *closes(b, {D2: "110", D3: "132"}),
    )
    result = report(client)
    assert result["portfolio_return"] == "0.160000"
    b_row, a_row = result["holdings"]
    assert b_row["ticker"] == "BBB" and b_row["contribution"] == "0.110000" and not b_row["closed"]
    assert a_row["ticker"] == "AAA" and a_row["contribution"] == "0.050000" and a_row["closed"]
    assert (
        client.post(
            "/cash",
            json={"kind": "deposit", "effective_date": str(D1), "currency": "AUD", "amount": "500"},
        ).status_code
        == 201
    )
    assert report(client) == result


def test_post_sale_income_is_linked_to_the_paying_security(client, save):
    a = make_security("AAA")
    save(
        a,
        buy(a, "10", "10", on=D1),
        sell(a, "10", "11", on=D2),
        *closes(a, {D1: "10", D2: "11", D3: "12", D4: "13"}),
    )
    payment(client, "AAA", D3, "2")
    payment(client, "AAA", D4, "3")
    payment(client, "AAA", D4 + timedelta(days=1), "7")
    assert report(client)["holdings"][0]["contribution"] == "0.100000"
    result = report(client, "total")
    assert result["holdings"][0]["closed"]
    assert result["holdings"][0]["contribution"] == "0.150000"
    assert result["sectors"][0]["cash_income"] == "5.00"


def test_price_gaps_and_stock_splits_do_not_create_artificial_gains(client, save):
    a, b, c = make_security("AAA"), make_security("BBB"), make_security("CCC")
    save(
        a,
        b,
        c,
        buy(a, "10", "10", on=D1),
        buy(b, "1", "1", on=D1),
        buy(c, "1", "100", on=D1),
        StockSplit(security=a, effective_date=D2, new_units=2, old_units=1, recorded_by_id=1),
        *closes(a, {D1: "10", D3: "5"}),
        *closes(b, {D2: "100", D3: "120"}),
    )
    result = report(client)
    assert result["carried_forward"] == ["AAA"] and result["unpriced"] == ["BBB", "CCC"]
    assert [(r["ticker"], Decimal(r["contribution"])) for r in result["holdings"]] == [
        ("BBB", Decimal("0.1")),
        ("AAA", 0),
    ]


def test_selected_period_rebases_growth_and_excludes_opening_income(client, save):
    a, b = make_security("AAA"), make_security("BBB")
    start = date(2025, 1, 2)
    base = date(2026, 1, 5)
    save(
        a,
        b,
        buy(a, "1", "50", on=start),
        buy(b, "1", "50", on=start),
        *closes(a, {start: "60", base: "75", D4: "90"}),
        *closes(b, {start: "60", base: "75", D4: "60"}),
    )
    payment(client, "AAA", base, "15")
    payment(client, "BBB", D2, "3")
    result = report(client, "total", "1m")
    assert result["start_date"] == str(base)
    assert [(r["ticker"], r["contribution"], r["cash_income"]) for r in result["holdings"]] == [
        ("AAA", "0.100000", "0.00"),
        ("BBB", "-0.080000", "3.00"),
    ]
    for basis in ("price", "total"):
        for period in ("1m", "3m", "ytd", "1y", "inception"):
            report(client, basis, period)


def test_mixed_currencies_are_rejected(client, save):
    a, b = make_security("AAA"), make_security("BBB")
    b.currency = "USD"
    save(a, b, buy(a, "1", "10", on=D1), buy(b, "1", "10", on=D1))
    for basis in ("price", "total"):
        response = client.get(PATH, params={"basis": basis})
        assert (
            response.status_code == 422 and "single portfolio currency" in response.json()["detail"]
        )
