from datetime import timedelta
from decimal import Decimal

import pytest

from app.models import Role, StockSplit
from factories import MARKET_DAY as TODAY
from factories import buy, closes, make_security, make_user, sell, sign_in

pytestmark = pytest.mark.usefixtures("fixed_market_day")

START = TODAY - timedelta(days=5)
PATH = "/allocation"
PREVIEW = PATH + "/preview"


def plan(**weights):
    return {
        "currency": "AUD",
        "revision": 0,
        "drift_limit_pp": "5",
        "concentration_limit_pct": "25",
        "targets": [{"ticker": t, "percent": str(p)} for t, p in weights.items()],
    }


@pytest.fixture
def client(db, save, client_with_session):
    save(make_user(Role.OPERATIONS))
    client = client_with_session(db)
    sign_in(client, Role.OPERATIONS)
    return client


def deposit(client, amount="1000", currency="AUD"):
    data = {"kind": "deposit", "effective_date": str(START), "amount": amount, "currency": currency}
    assert client.post("/cash", json=data).status_code == 201


@pytest.fixture
def ledger_client(client, save):
    a, b = make_security("BHP"), make_security("CBA", sector="Financials")
    save(a, b, buy(a, "80", "10", on=START), *closes(a, {TODAY: "10"}), *closes(b, {TODAY: "15"}))
    deposit(client)
    return client


def test_preview_is_read_only_separates_cash_and_funds_whole_unit_purchases(ledger_client):
    client = ledger_client
    original = client.get(PATH).json()
    assert original["simulation"] is None and original["rows"][0]["target_pct"] is None
    assert original["rows"][0]["concentrated"] and original["total_value"] == "1000.00"
    response = client.post(PREVIEW, json=plan(BHP=40, CBA=50))
    assert response.status_code == 200, response.text
    report = response.json()
    assert report["warnings"] == []
    a, b, cash = report["rows"]
    assert [a["sector"], b["sector"], cash["sector"]] == ["Materials", "Financials", None]
    assert a["drift_pp"] == "40.00" and a["outside_limit"] and a["concentrated"]
    assert b["weight_pct"] == "0.00" and b["drift_pp"] == "-50.00"
    assert cash["ticker"] is None and Decimal(cash["target_pct"]) == 10 and not cash["concentrated"]
    preview = report["simulation"]
    sale, purchase = preview["trades"]
    assert (sale["ticker"], sale["side"], Decimal(sale["units"])) == ("BHP", "SELL", 40)
    assert (purchase["ticker"], purchase["side"], Decimal(purchase["units"])) == ("CBA", "BUY", 33)
    assert purchase["projected_pct"] == "49.50"
    assert sale["projected_value"] == "400.00" and purchase["projected_value"] == "495.00"
    assert preview["sales"] == "400.00" and preview["purchases"] == "495.00"
    assert preview["cash_reserve"] == "100.00" and preview["projected_cash"] == "105.00"
    assert client.get(PATH).json() == original
    assert client.get("/trades").json()["total"] == 1
    assert client.get("/cash/balances").json()[0]["balance"] == "200.00"
    assert client.get("/trades/events").json()["total"] == 1


def test_revision_conflicts_and_snapshots(ledger_client):
    client = ledger_client
    first = plan(BHP=75)
    saved = client.post(PATH, json=first)
    assert saved.status_code == 201, saved.text
    report = saved.json()
    assert report == client.get(PATH).json()
    assert report["plan"]["revision"] == 1 and report["saved_by"] == "Test operations"
    assert report["rows"][0]["outside_limit"]
    assert client.post(PATH, json=report["plan"]).status_code == 409
    assert client.post(PATH, json=first).status_code == 409
    assert client.post(PREVIEW, json=first).status_code == 409
    second = {**plan(BHP=80), "revision": 1, "concentration_limit_pct": "80"}
    updated = client.post(PATH, json=second).json()
    assert updated["plan"]["revision"] == 2
    assert not updated["rows"][0]["outside_limit"] and not updated["rows"][0]["concentrated"]
    assert updated["simulation"]["trades"] == []
    events = client.get("/trades/events").json()["items"]
    assert len(events) == 3 and events[0]["action"] == "allocation"
    assert events[0]["before"] == events[1]["after"]
    assert events[0]["after"]["BHP (%)"] == "80.00" and events[0]["after"]["cash_pct"] == "20.00"
    assert client.get("/trades").json()["total"] == 1


@pytest.mark.parametrize("role", [Role.ANALYST, Role.PORTFOLIO_MANAGER])
def test_permissions(db, save, client_with_session, role):
    save(make_user(role), make_security("BHP"))
    client = client_with_session(db)
    data = plan(BHP=30)
    assert client.get(PATH).status_code == 401
    assert client.post(PREVIEW, json=data).status_code == 401
    assert client.post(PATH, json=data).status_code == 401
    sign_in(client, role)
    assert client.get(PATH).status_code == 200
    assert client.post(PREVIEW, json=data).status_code == 200
    assert client.post(PATH, json=data).status_code == (
        201 if role == Role.PORTFOLIO_MANAGER else 403
    )


def test_invalid_inputs_cannot_change_saved_plan(ledger_client):
    client = ledger_client
    for data in (
        plan(BHP=50, CBA="50.01"),
        plan(BHP=-1),
        plan(BHP="1.001"),
        plan(ABC=10),
        plan(BHP=10, bhp=2),
        {**plan(), "drift_limit_pp": 0},
        {**plan(), "concentration_limit_pct": 101},
        {**plan(), "currency": "XXX"},
        {**plan(), "recorded_by_id": 7},
    ):
        for path in (PATH, PREVIEW):
            assert client.post(path, json=data).status_code == 422
    assert client.get(PATH).json()["plan"]["revision"] == 0


def test_foreign_cash_targets_and_prices_are_isolated(ledger_client, save):
    client = ledger_client
    us = make_security("MSFT")
    us.currency = "USD"
    save(us, *closes(us, {TODAY: "100"}))
    deposit(client, "502", "USD")
    assert client.post(PREVIEW, json=plan(MSFT=100)).status_code == 422
    report = client.post(PATH, json={**plan(MSFT=100), "currency": "USD"}).json()
    assert report["currencies"] == ["AUD", "USD"] and report["tickers"] == ["MSFT"]
    assert report["total_value"] == "502.00"
    assert report["simulation"]["projected_cash"] == "2.00"
    aud = client.get(PATH).json()
    assert aud["total_value"] == "1000.00" and aud["plan"]["revision"] == 0


def test_incomplete_cash_or_prices_prevent_simulation(client, save):
    a, b = make_security("BHP"), make_security("CBA")
    save(a, b, buy(a, "10", "10", on=START))
    data = plan(CBA=10)

    def preview():
        view = client.post(PREVIEW, json=data).json()
        assert view["simulation"] is None
        return view

    assert any("Cash fell" in w for w in preview()["warnings"])
    deposit(client)
    assert preview()["total_value"] is None
    save(*closes(a, {TODAY: "9"}))
    unpriced = preview()
    assert unpriced["total_value"] == "990.00" and "CBA" in unpriced["warnings"][0]
    save(*closes(b, {TODAY - timedelta(days=10): "1"}))
    assert "stale" in preview()["warnings"][0]
    save(*closes(b, {TODAY: "1"}))
    assert client.post(PREVIEW, json=data).json()["simulation"] is not None


def test_missing_funding_after_an_oversell_cannot_be_hidden_by_a_deposit(client, save):
    a = make_security("BHP")
    save(a, buy(a, "1", "10", on=START), sell(a, "2", "11", on=TODAY), *closes(a, {TODAY: "11"}))
    deposit(client)
    report = client.post(PREVIEW, json=plan()).json()
    assert report["total_value"] is None and report["simulation"] is None
    assert "exceeded" in report["warnings"][0]


def test_split_adjusted_fractional_exit_cannot_sell_more_than_held(client, save):
    a = make_security("BHP")
    save(
        a,
        buy(a, "3", "10", on=START),
        *closes(a, {TODAY - timedelta(days=1): "10"}),
        StockSplit(security=a, effective_date=TODAY, new_units=1, old_units=2, recorded_by_id=1),
    )
    deposit(client, "100")
    report = client.post(PREVIEW, json=plan()).json()
    assert report["total_value"] == "100.00"
    sale = report["simulation"]["trades"][0]
    assert Decimal(sale["units"]) == Decimal("1.5") and Decimal(sale["price"]) == 20
    assert sale["projected_value"] == "0.00"
    assert sale["projected_pct"] == "0.00" and report["simulation"]["projected_cash"] == "100.00"


def test_split_adjusted_price_is_rounded_only_for_display(client, save):
    security = make_security("BHP")
    save(
        security,
        buy(security, "10000", "1", on=START),
        *closes(security, {TODAY - timedelta(days=1): "1"}),
        StockSplit(
            security=security, effective_date=TODAY, new_units=3, old_units=1, recorded_by_id=1
        ),
    )
    deposit(client, "10000")
    report = client.post(PATH, json=plan()).json()
    assert report == client.get(PATH).json()
    assert report["rows"][0]["quantity"] == "30000.000000"
    assert report["rows"][0]["price"] == "0.333333"
    assert report["rows"][0]["value"] == "10000.00"
    assert report["simulation"]["projected_cash"] == "10000.00"


def test_projected_values_reconcile_with_cash_for_subcent_prices(client, save):
    stock = make_security("BHP")
    save(stock, buy(stock, "3", "1", on=START), *closes(stock, {TODAY: "1.005"}))
    deposit(client, "10")
    report = client.post(PREVIEW, json=plan(BHP=20)).json()
    simulation = report["simulation"]
    (trade,) = simulation["trades"]
    assert trade["side"] == "SELL" and trade["amount"] == "1.01"
    assert trade["projected_value"] == "2.01"
    assert Decimal(trade["projected_value"]) + Decimal(simulation["projected_cash"]) == Decimal(
        report["total_value"]
    )


def test_largest_gap_is_funded_first_and_buying_never_spends_reserved_cash(client, save):
    a, b, c = (make_security(t) for t in ("AAA", "BBB", "CCC"))
    save(
        a,
        b,
        c,
        buy(a, "2", "30", on=START),
        *closes(a, {TODAY: "30"}),
        *closes(b, {TODAY: "5"}),
        *closes(c, {TODAY: "2"}),
    )
    deposit(client, "100")
    report = client.post(PREVIEW, json=plan(AAA=40, BBB=15, CCC=35)).json()
    simulation = report["simulation"]
    assert [(t["ticker"], t["amount"]) for t in simulation["trades"]] == [("CCC", "30.00")]
    assert simulation["projected_cash"] == simulation["cash_reserve"] == "10.00"


def test_empty_portfolio_can_store_a_cash_only_target(client):
    report = client.post(PATH, json=plan()).json()
    assert Decimal(report["total_value"]) == 0 and report["simulation"] is None
    assert report["rows"][0]["weight_pct"] is None
    deposit(client)
    result = client.get(PATH).json()
    assert result["rows"][0]["weight_pct"] == "100.00"
    assert result["simulation"]["trades"] == []
