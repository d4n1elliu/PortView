from datetime import date

import pytest

from app.models import BenchmarkPrice, Role, StockSplit
from factories import buy, closes, make_security, make_user, sign_in

PATH = "/portfolio/risk"
D1, D2, D3, D4 = [date(2026, 2, i) for i in range(2, 6)]


@pytest.fixture
def client(db, save, client_with_session):
    save(make_user(Role.OPERATIONS))
    client = client_with_session(db)
    assert client.get(PATH).status_code == 401
    sign_in(client, Role.OPERATIONS)
    return client


@pytest.fixture
def stock(save):
    a = make_security("BHP")
    save(a, buy(a, "10", "10", on=D1), *closes(a, {D1: "10", D2: "8", D3: "10", D4: "9"}))
    return a


def risk(client, **params):
    response = client.get(PATH, params=params)
    assert response.status_code == 200, response.text
    return response.json()


def test_comparison_requires_exact_closes_in_matching_currency(client, stock, save, db):
    v = save(make_security("VAS"))
    save(*closes(v, {D1: "100", D3: "90", D4: "99"}))
    report = risk(client)
    assert report["period"] == "inception" and report["basis"] == "price"
    assert report["observations"] == 3
    assert report["portfolio"]["max_drawdown"] == "-0.200000"
    assert report["portfolio"]["current_drawdown"] == "-0.100000"
    assert report["portfolio"]["recovery_days"] == 1
    assert report["benchmark"] is None
    assert all(p["benchmark"] is None for p in report["drawdowns"])
    save(*closes(v, {D2: "100"}))
    matched = risk(client)
    assert matched["benchmark_ticker"] == "VAS"
    assert matched["benchmark"]["max_drawdown"] == "-0.100000"
    assert matched["drawdowns"][-1] == {
        "as_of": str(D4),
        "portfolio": "-0.100000",
        "benchmark": "-0.010000",
    }
    assert risk(client, basis="total")["benchmark"] is None
    save(
        *(
            BenchmarkPrice(security_id=v.id, price_date=day, adjusted_close=price)
            for day, price in zip((D1, D2, D3, D4), (100, 110, 88, 110), strict=True)
        )
    )
    assert risk(client, basis="total")["benchmark"]["max_drawdown"] == "-0.200000"
    v.currency = "USD"
    db.flush()
    for basis in ("price", "total"):
        assert risk(client, basis=basis)["benchmark"] is None


def test_transfers_never_change_drawdown_and_income_changes_only_total(client, stock):
    price = risk(client)
    assert (
        client.post(
            "/cash",
            json={"kind": "deposit", "effective_date": str(D1), "currency": "AUD", "amount": "200"},
        ).status_code
        == 201
    )
    assert (
        client.post(
            "/cash",
            json={
                "kind": "withdrawal",
                "effective_date": str(D3),
                "currency": "AUD",
                "amount": "60",
            },
        ).status_code
        == 201
    )
    payment = client.post(
        "/income", json={"kind": "dividend", "ticker": "BHP", "paid_on": str(D2), "amount": "20"}
    ).json()
    assert risk(client) == price
    total = risk(client, basis="total")
    assert total["drawdowns"][1]["portfolio"] == "0.000000"
    assert total["portfolio"]["max_drawdown"] == "-0.100000"
    assert (
        client.post(f"/income/{payment['id']}/void", json={"reason": "Correction"}).status_code
        == 204
    )
    assert risk(client, basis="total")["portfolio"] == price["portfolio"]


def test_period_resets_the_peak_and_discloses_sparse_history(client, stock, save):
    end = date(2026, 3, 5)
    save(*closes(stock, {end: "9.9"}))
    month = risk(client, period="1m")
    assert month["start_date"] == str(D4) and month["as_of"] == str(end)
    assert month["portfolio"]["max_drawdown"] == "0.000000"
    assert month["portfolio"]["annualised_volatility"] is None and month["sparse_history"]
    assert risk(client)["portfolio"]["max_drawdown"] == "-0.200000"
    assert risk(client, period="1y")["portfolio"] is None


def test_splits_and_new_purchases_do_not_create_drawdowns(client, save):
    a = make_security("ABC")
    save(
        a,
        buy(a, "10", "10", on=D1),
        StockSplit(security=a, effective_date=D2, new_units=2, old_units=1, recorded_by_id=1),
        buy(a, "10", "5", on=D3),
        *closes(a, {D1: "10", D2: "5", D3: "5"}),
    )
    report = risk(client)
    assert report["portfolio"]["max_drawdown"] == "0.000000"
    assert report["portfolio"]["annualised_volatility"] == "0.000000"


def test_empty_short_invalid_and_mixed_currency_histories(client, save):
    assert risk(client)["drawdowns"] == []
    assert client.get(PATH + "?period=2y").status_code == 422
    assert client.get(PATH + "?basis=other").status_code == 422
    a, b = make_security("ABC"), make_security("XYZ")
    b.currency = "USD"
    save(a, buy(a, "1", "1", on=D1), *closes(a, {D1: "1"}))
    assert risk(client)["portfolio"] is None
    save(b, buy(b, "1", "1", on=D2))
    for basis in ("price", "total"):
        assert client.get(PATH, params={"basis": basis}).status_code == 422
