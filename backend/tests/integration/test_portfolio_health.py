from datetime import timedelta
from decimal import Decimal

import pytest

from app.models import CashTransfer, IncomePayment, Role
from factories import MARKET_DAY as TODAY
from factories import buy, closes, make_security, make_user, sell, sign_in

pytestmark = pytest.mark.usefixtures("fixed_market_day")

PATH = "/portfolio/health"
START = TODAY - timedelta(days=14)
PREVIOUS = TODAY - timedelta(days=1)


@pytest.fixture
def client(db, save, client_with_session):
    save(make_user(Role.OPERATIONS))
    client = client_with_session(db)
    sign_in(client, Role.OPERATIONS)
    return client


def deposit(amount="1000", currency="AUD", day=START):
    return CashTransfer(
        kind="deposit",
        reference="",
        amount=Decimal(amount),
        currency=currency,
        effective_date=day,
        recorded_by_id=1,
    )


def health(client):
    response = client.get(PATH)
    assert response.status_code == 200, response.text
    assert response.headers["cache-control"] == "no-store"
    return response.json()


def test_private_read_access_and_no_activity(db, save, client_with_session):
    save(make_user(Role.ANALYST), make_security("BHP"))
    client = client_with_session(db)
    assert client.get(PATH).status_code == 401
    sign_in(client, Role.ANALYST)
    assert health(client) == {
        "as_of": str(TODAY),
        "has_activity": False,
        "alerts": [],
        "unavailable": [],
        "drawdown": None,
        "preferences": {
            "can_manage": False,
            "email_available": False,
            "drawdown_limit_pct": "10.00",
            "email_kinds": [],
        },
    }
    save(deposit())
    report = health(client)
    assert report["has_activity"] and not report["alerts"] and report["unavailable"]
    assert client.get("/trades/events").json()["total"] == 0


def test_stale_missing_and_future_prices_clear_on_refresh(client, save):
    a, b = make_security("BHP"), make_security("CBA")
    save(
        a,
        b,
        deposit(),
        buy(a, "40", "10", on=START),
        buy(b, "10", "10", on=START),
        *closes(a, {START: "10"}),
        *closes(b, {TODAY + timedelta(days=1): "15"}),
    )
    report = health(client)
    assert [(a["kind"], a["ticker"], a["price_date"]) for a in report["alerts"]] == [
        ("stale_price", "BHP", str(START)),
        ("missing_price", "CBA", None),
    ]
    assert report["drawdown"] is None and len(report["unavailable"]) == 2
    save(*closes(a, {TODAY: "10"}), *closes(b, {TODAY: "10"}))
    updated = health(client)
    assert [a["kind"] for a in updated["alerts"]] == ["concentration"]
    assert updated["drawdown"] is None
    assert updated["unavailable"] == ["Drawdown needs historical prices for CBA."]

    save(*closes(b, {START: "10"}))
    complete = health(client)
    assert complete["unavailable"] == []
    assert Decimal(complete["drawdown"]["decline_pct"]) == 0


def test_historical_shortfall_and_closed_oversell_remain_visible(client, save):
    stock = make_security("BHP")
    save(
        stock,
        buy(stock, "2", "10", on=START),
        sell(stock, "3.25", "10", on=PREVIOUS),
        deposit(day=TODAY),
    )
    report = health(client)
    oversold, shortfall = report["alerts"]
    assert oversold["ticker"] == "BHP" and Decimal(oversold["units"]) == Decimal("1.25")
    assert shortfall == {
        "kind": "cash_shortfall",
        "first_shortfall_on": str(START),
        "currency": "AUD",
    }
    assert len(report["unavailable"]) == 2
    save(deposit("20"))
    assert [a["kind"] for a in health(client)["alerts"]] == ["oversold"]


def test_latest_saved_limits_apply_to_holdings_cash_and_unheld_targets(client, save):
    stock = make_security("BHP")
    save(
        stock,
        make_security("CBA"),
        deposit(),
        buy(stock, "80", "10", on=START),
        *closes(stock, {TODAY: "10"}),
    )
    plan = {
        "currency": "AUD",
        "revision": 0,
        "drift_limit_pp": "5",
        "concentration_limit_pct": "79.99",
        "targets": [{"ticker": "BHP", "percent": "75"}, {"ticker": "CBA", "percent": "10"}],
    }
    assert client.post("/allocation", json=plan).status_code == 201
    report = health(client)
    assert [(a["ticker"], a["drift_pp"]) for a in report["alerts"] if a["kind"] == "drift"] == [
        ("BHP", "5.00"),
        ("CBA", "-10.00"),
        (None, "5.00"),
    ]
    assert report["alerts"][1] == {
        "kind": "concentration",
        "currency": "AUD",
        "ticker": "BHP",
        "weight_pct": "80.00",
        "limit_pct": "79.99",
    }
    assert report["drawdown"] is None and "two valuations" in report["unavailable"][0]
    plan.update(revision=1, concentration_limit_pct="80", drift_limit_pp="10.01")
    assert client.post("/allocation", json=plan).status_code == 201
    assert health(client)["alerts"] == []


def test_currency_and_invalid_history_do_not_contaminate_other_weights(client, save):
    a, b = make_security("BHP"), make_security("XYZ")
    b.currency = "USD"
    save(
        a,
        b,
        deposit(),
        buy(a, "25", "10", on=START),
        buy(b, "50", "10", on=START),
        *closes(a, {TODAY: "10"}),
        *closes(b, {TODAY: "10"}),
    )
    report = health(client)
    assert [(a["kind"], a["currency"]) for a in report["alerts"]] == [("cash_shortfall", "USD")]
    assert report["drawdown"] is None and "single trading currency" in report["unavailable"][-1]
    save(deposit(currency="USD"))
    report = health(client)
    assert [(a["kind"], a["currency"]) for a in report["alerts"]] == [("concentration", "USD")]
    assert report["drawdown"] is None


def test_current_total_return_drawdown_tracks_income_and_recovery(client, save):
    stock = make_security("BHP")
    save(
        stock,
        deposit(),
        deposit("900", "USD"),
        buy(stock, "10", "10", on=START),
        *closes(stock, {START: "10", START + timedelta(days=1): "6", PREVIOUS: "8"}),
        IncomePayment(
            security=stock,
            kind="dividend",
            amount=Decimal("10"),
            paid_on=PREVIOUS,
            recorded_by_id=1,
        ),
    )
    report = health(client)
    assert report["unavailable"] == [] and report["alerts"] == []
    drawdown = report["drawdown"]
    assert drawdown["peak_date"] == str(START) and drawdown["as_of"] == str(PREVIOUS)
    risk = client.get("/portfolio/risk?basis=total").json()["portfolio"]
    assert Decimal(drawdown["decline_pct"]) == -Decimal(risk["current_drawdown"]) * 100 == 10
    save(*closes(stock, {TODAY: "10"}))
    assert Decimal(health(client)["drawdown"]["decline_pct"]) == 0


def test_drawdown_waits_for_the_first_valuation_after_a_trade(client, save):
    stock = make_security("BHP")
    save(
        stock,
        deposit(),
        buy(stock, "10", "10", on=START),
        *closes(stock, {START: "10", PREVIOUS: "8"}),
        buy(stock, "1", "8", on=TODAY),
    )
    report = health(client)
    assert report["drawdown"] is None and "latest trade" in report["unavailable"][0]
    save(*closes(stock, {TODAY: "8"}))
    assert Decimal(health(client)["drawdown"]["decline_pct"]) == 20
