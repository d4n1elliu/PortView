from datetime import UTC, date, datetime
from decimal import Decimal

import pytest

from app.models import ImportBatch, Role, StockSplit
from factories import buy, closes, make_security, make_user, sell, sign_in

MONDAY = date(2026, 11, 9)
TUESDAY = date(2026, 11, 10)


@pytest.fixture
def client(db, save, client_with_session):
    bhp, cba, _ = save(make_security("BHP"), make_security("CBA"), make_security("CSL"))
    save(buy(bhp, "100", "40", on=MONDAY), buy(cba, "10", "150", on=MONDAY))
    save(sell(cba, "10", "160", on=TUESDAY))
    save(*closes(bhp, {TUESDAY: "42", MONDAY: "41"}))
    save(make_user(Role.ANALYST))
    client = client_with_session(db)
    sign_in(client, Role.ANALYST)
    return client


def test_the_position_in_one_security_is_valued_with_its_weight(client):
    holding = client.get("/holdings/bhp").json()

    assert holding["ticker"] == "BHP"
    assert holding["security_name"] == "BHP Limited"
    assert holding["quantity"] == "100.000000"
    assert holding["market_value"] == "4200.00"
    assert holding["weight"] == "1.000000"


def test_a_closed_position_keeps_its_realised_profit(client):
    holding = client.get("/holdings/CBA").json()

    assert holding["quantity"] == "0.000000"
    assert holding["realised_pnl"] == "100.00"
    assert holding["market_value"] is None


def test_a_security_that_was_never_traded_has_a_position_of_zero(client):
    holding = client.get("/holdings/CSL").json()

    assert holding["ticker"] == "CSL"
    assert holding["quantity"] == "0"
    assert holding["cost_basis"] == "0.00"
    assert holding["average_cost"] is None


def test_the_prices_of_one_security_are_listed_oldest_first(client):
    assert client.get("/securities/bhp/prices").json() == [
        {"date": "2026-11-09", "close": "41.000000"},
        {"date": "2026-11-10", "close": "42.000000"},
    ]
    assert client.get("/securities/CSL/prices").json() == []


def test_history_includes_every_execution_grouped_by_date_and_side(client, save, monkeypatch):
    monkeypatch.setattr("app.routes.securities.market_today", lambda: TUESDAY)
    stock = save(make_security("RIO"))
    save(
        *(buy(stock, "0.5", "45", on=TUESDAY) for _ in range(500)),
        buy(stock, "10", "40", on=MONDAY),
        sell(stock, "3", "48", on=TUESDAY),
        buy(stock, "2", "46.125", on=TUESDAY),
    )
    history = client.get("/securities/rio/history").json()

    assert history["prices"] == []
    assert history["price_status"] == "missing"
    first, buys, sales = history["events"]
    assert first["trade_date"] == MONDAY.isoformat()
    assert first["count"] == 1
    assert buys == {
        "trade_date": TUESDAY.isoformat(),
        "side": "BUY",
        "count": 501,
        "quantity": "252.000000",
        "min_price": "45.000000",
        "max_price": "46.125000",
    }
    assert sales["side"] == "SELL"
    assert sales["quantity"] == "3.000000"


def test_history_uses_only_current_executions_and_closes(client, save, monkeypatch):
    monkeypatch.setattr("app.routes.securities.market_today", lambda: MONDAY)
    stock = save(make_security("WOW"))
    removed = datetime.now(UTC)
    void = buy(stock, "5", "43", on=MONDAY)
    void.voided_at = removed
    imported = buy(stock, "7", "41", on=MONDAY)
    imported.import_batch = ImportBatch(
        file_name="trades.csv",
        file_hash="a" * 64,
        row_count=1,
        rolled_back_at=removed,
        imported_by=make_user(Role.OPERATIONS, user_id=2),
    )
    corrected = buy(stock, "1", "40", on=MONDAY)
    corrected.revision = 2
    save(void, imported, corrected, buy(stock, "3", "45", on=TUESDAY))
    save(*closes(stock, {MONDAY: "41", TUESDAY: "45"}))

    history = client.get("/securities/WOW/history").json()

    assert history["prices"] == [{"date": MONDAY.isoformat(), "close": "41.000000"}]
    assert history["day_change"] is None
    (event,) = history["events"]
    assert event["count"] == 1
    assert event["quantity"] == "1.000000"


def test_history_adjusts_closes_but_preserves_the_original_trade(client, save, monkeypatch):
    monkeypatch.setattr("app.routes.securities.market_today", lambda: TUESDAY)
    stock = save(make_security("WES"))
    save(
        buy(stock, "10", "39", on=MONDAY),
        *closes(stock, {MONDAY: "40", TUESDAY: "21"}),
        StockSplit(
            security=stock,
            effective_date=TUESDAY,
            new_units=2,
            old_units=1,
            recorded_by=make_user(Role.OPERATIONS, user_id=2),
        ),
    )
    history = client.get("/securities/WES/history").json()

    assert [Decimal(p["close"]) for p in history["prices"]] == [20, 21]
    assert history["day_change"] == "0.050000"
    assert history["previous_price_date"] == MONDAY.isoformat()
    assert history["price_status"] == "current"
    assert history["events"][0]["quantity"] == "10.000000"
    assert history["events"][0]["min_price"] == "39.000000"


def test_history_has_a_quote_without_a_position_and_omits_stale_day_changes(
    client, save, monkeypatch
):
    stock = save(make_security("TLS"))
    save(*closes(stock, {MONDAY: "4", TUESDAY: "5"}))
    monkeypatch.setattr("app.routes.securities.market_today", lambda: TUESDAY)
    history = client.get("/securities/TLS/history").json()
    assert history["events"] == []
    assert history["day_change"] == "0.250000"

    monkeypatch.setattr("app.routes.securities.market_today", lambda: date(2026, 11, 17))
    stale = client.get("/securities/TLS/history").json()
    assert stale["price_status"] == "stale"
    assert stale["day_change"] is None
    assert stale["previous_price_date"] is None


@pytest.mark.parametrize(
    "path", ["/holdings/XYZ", "/securities/XYZ/prices", "/securities/XYZ/history"]
)
def test_an_unknown_ticker_is_not_found(client, path):
    response = client.get(path)

    assert response.status_code == 404
    assert response.json() == {"detail": "No security has the ticker 'XYZ'."}
