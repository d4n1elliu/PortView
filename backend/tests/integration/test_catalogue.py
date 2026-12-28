from datetime import date, timedelta
from decimal import Decimal
from unittest.mock import Mock

import pytest

from app.domain.pricing import DailyClose
from app.models import Role, StockSplit
from app.services.market_time import market_today
from app.services.price_refresh import refresh_prices
from factories import buy, closes, make_security, make_user, sign_in

PATH = "/securities"
DETAILS = {"name": "Example Fund", "sector": "Diversified", "asset_class": "ETF"}
NEW = {**DETAILS, "ticker": "ABC"}
CHANGE = {"revision": 1, "reason": "Correct catalogue"}


@pytest.fixture
def client(db, save, client_with_session):
    save(make_user(Role.OPERATIONS))
    client = client_with_session(db)
    sign_in(client, Role.OPERATIONS)
    return client


def entries(client):
    response = client.get(PATH + "/catalogue")
    assert response.status_code == 200
    return response.json()


@pytest.mark.parametrize("role", [Role.ANALYST, Role.PORTFOLIO_MANAGER, Role.PERSONAL])
def test_catalogue_writes_require_operations(db, save, client_with_session, role):
    save(make_user(role), make_security("BHP"))
    client = client_with_session(db)
    assert client.get(PATH + "/catalogue").status_code == 401
    assert client.post(PATH, json=NEW).status_code == 401
    sign_in(client, role)
    assert entries(client)[0]["ticker"] == "BHP"
    for suffix, data in (
        ("", NEW),
        ("/BHP/edit", {**DETAILS, **CHANGE}),
        ("/BHP/archive", CHANGE),
        ("/BHP/restore", CHANGE),
    ):
        assert client.post(PATH + suffix, json=data).status_code == 403
    assert client.get("/trades/events").json()["total"] == 0


def test_add_normalises_provider_code_and_makes_security_available(client):
    response = client.post(PATH, json={**NEW, "ticker": " abc.aX ", "name": " Example  Fund "})
    assert response.status_code == 201, response.text
    security = response.json()
    assert security == {**NEW, "id": security["id"], "currency": "AUD"}
    assert client.post(PATH, json=NEW).status_code == 409
    assert client.get(PATH).json() == [security]
    (row,) = entries(client)
    assert row["revision"] == 1 and row["archived_at"] is None
    assert row["price_status"] == "missing" and row["price_date"] is None and row["close"] is None
    assert client.get("/holdings").json() == []
    assert client.get("/holdings/ABC").json()["quantity"] == "0"
    trade = {
        "ticker": "ABC",
        "quantity": "2",
        "price": "5",
        "side": "BUY",
        "trade_date": "2025-01-01",
    }
    assert client.post("/trades/preview", json=trade).status_code == 200
    assert client.put("/watchlist/ABC", json={"target": None}).status_code == 204
    assert client.get("/watchlist").json()[0]["name"] == NEW["name"]
    (event,) = client.get("/trades/events").json()["items"]
    assert event["action"] == "add_security" and event["actor"] == "Test operations"
    assert event["after"]["ticker"] == "ABC" and event["before"] is None


def test_catalogue_shows_split_adjusted_closes_through_the_market_date(client, save, monkeypatch):
    today = date(2026, 11, 10)
    yesterday = today - timedelta(days=1)
    tomorrow = today + timedelta(days=1)
    monkeypatch.setattr("app.services.catalogue.market_today", lambda: today)
    bhp, cba, tls = save(*(make_security(ticker) for ticker in ["BHP", "CBA", "TLS"]))
    save(
        *closes(bhp, {yesterday: "41", tomorrow: "80"}),
        *closes(cba, {yesterday: "101.123456"}),
        *closes(tls, {tomorrow: "4"}),
        StockSplit(
            security=bhp,
            effective_date=today,
            new_units=2,
            old_units=1,
            recorded_by_id=1,
        ),
    )

    first, other, future = entries(client)
    assert first["price_date"] == yesterday.isoformat() and first["price_status"] == "current"
    assert Decimal(first["close"]) == Decimal("20.5")
    assert other["close"] == "101.123456"
    assert future["price_status"] == "missing" and future["close"] is None


def test_bad_catalogue_entries_leave_no_records(client):
    for change in (
        {"ticker": ""},
        {"ticker": ".AX"},
        {"ticker": "ABC.AX.AX"},
        {"ticker": "AB/CD"},
        {"ticker": "A" * 13},
        {"ticker": "ABC.NZ"},
        {"currency": "USD"},
        {"name": " "},
        {"name": "a" * 201},
        {"sector": "A\nB"},
        {"asset_class": ""},
        {"archived_at": None},
        {"revision": 4},
    ):
        assert client.post(PATH, json={**NEW, **change}).status_code == 422
    assert entries(client) == []
    assert client.get("/trades/events").json()["total"] == 0


def test_edit_protects_identity_and_history_and_rejects_stale_changes(client, save):
    security = save(make_security("BHP"))
    save(buy(security, "3", "40"))
    path = PATH + "/BHP/edit"
    data = {**DETAILS, **CHANGE}
    for change in ({"ticker": "CBA"}, {"currency": "USD"}, {"reason": " "}):
        assert client.post(path, json={**data, **change}).status_code == 422
    assert client.post(PATH + "/XXX/edit", json=data).status_code == 404
    assert client.post(path, json=data).status_code == 200
    assert client.post(path, json={**data, "sector": "New"}).status_code == 409
    assert client.post(path, json={**data, "revision": 2}).status_code == 422
    (row,) = entries(client)
    assert row["ticker"] == "BHP" and row["revision"] == 2 and row["id"] == security.id
    holding = client.get("/holdings/BHP").json()
    assert holding["security_name"] == DETAILS["name"] and holding["cost_basis"] == "120.00"
    (event,) = client.get("/trades/events").json()["items"]
    assert event["before"]["sector"] == "Materials" and event["after"]["sector"] == "Diversified"
    assert event["reason"] == CHANGE["reason"] and event["action"] == "edit_security"


def test_archiving_excludes_ticker_from_writes_and_refresh_until_restored(client, db, save):
    today = market_today()
    past = today - timedelta(days=15)
    security = save(make_security("ABC"))
    save(*closes(security, {past: "31"}))
    assert entries(client)[0]["price_status"] == "stale"
    path = PATH + "/ABC"
    assert client.post(path + "/archive", json=CHANGE).status_code == 200
    (archived,) = entries(client)
    assert archived["archived_at"] and archived["revision"] == 2
    assert archived["price_date"] == past.isoformat() and Decimal(archived["close"]) == 31
    assert client.get(PATH).json() == []
    assert client.post(PATH, json=NEW).status_code == 409
    assert client.post(path + "/restore", json=CHANGE).status_code == 409
    assert client.post(path + "/edit", json={**DETAILS, **CHANGE, "revision": 2}).status_code == 409
    assert client.put("/watchlist/ABC", json={"target": None}).status_code == 404
    assert "ABC" not in client.get("/allocation").json()["tickers"]
    trade = {"ticker": "ABC", "quantity": "1", "price": "2", "side": "BUY", "trade_date": str(past)}
    assert client.post("/trades/preview", json=trade).status_code == 422
    csv = "trade_date,ticker,side,quantity,price\n2025-01-01,ABC,BUY,1,2"
    assert (
        client.post("/trades/import", files={"file": ("trade.csv", csv, "text/csv")}).status_code
        == 422
    )
    split = {"ticker": "ABC", "effective_date": str(today), "old_units": 1, "new_units": 2}
    assert client.post("/corporate-actions/preview", json=split).status_code == 422
    provider = Mock()
    provider.fetch_closes.return_value = [DailyClose(today, Decimal("35"))]
    assert refresh_prices(db, provider, today).attempted == 0
    provider.fetch_closes.assert_not_called()
    assert client.post(path + "/restore", json={**CHANGE, "revision": 2}).status_code == 200
    assert refresh_prices(db, provider, today).saved == 1
    assert provider.fetch_closes.call_args.args[0] == "ABC"
    assert [r["date"] for r in client.get(path + "/prices").json()] == [str(past), str(today)]
    (restored,) = entries(client)
    assert restored["id"] == security.id and restored["revision"] == 3
    assert restored["price_status"] == "current" and restored["archived_at"] is None
    assert Decimal(restored["close"]) == 35
    events = client.get("/trades/events").json()["items"]
    assert [e["action"] for e in events] == ["restore_security", "archive_security"]
    assert events[0]["before"] == events[1]["after"]


def test_cannot_archive_the_benchmark_or_linked_securities(client, save):
    held, _, _, _ = save(*(make_security(t) for t in ["BHP", "VAS", "ABC", "CBA"]))
    save(buy(held, "5", "10"))
    assert client.put("/watchlist/ABC", json={"target": None}).status_code == 204
    plan = {
        "currency": "AUD",
        "revision": 0,
        "drift_limit_pp": "5",
        "concentration_limit_pct": "25",
        "targets": [{"ticker": "CBA", "percent": "10"}],
    }
    assert client.post("/allocation", json=plan).status_code == 201
    for ticker in ("BHP", "VAS", "ABC", "CBA"):
        assert client.post(f"{PATH}/{ticker}/archive", json=CHANGE).status_code == 409
    assert all(row["archived_at"] is None for row in entries(client))
    assert client.delete("/watchlist/ABC").status_code == 204
    assert client.post(PATH + "/ABC/archive", json=CHANGE).status_code == 200
