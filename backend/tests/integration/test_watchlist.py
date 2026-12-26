from datetime import UTC, datetime, timedelta
from decimal import Decimal

import pytest

from app.models import Role, StockSplit
from app.services.market_time import market_today
from factories import closes, make_security, make_user, sign_in

TODAY = market_today()
PATH = "/watchlist"


@pytest.fixture
def client(db, save, client_with_session):
    save(make_user(), make_security("BHP"))
    client = client_with_session(db)
    sign_in(client, Role.ANALYST)
    return client


def watch(client, ticker="BHP", price=None, direction="at_or_above"):
    target = {"price": price, "direction": direction} if price is not None else None
    response = client.put(f"{PATH}/{ticker}", json={"target": target})
    assert response.status_code == 204, response.text


def items(client):
    response = client.get(PATH)
    assert response.status_code == 200
    assert response.headers["cache-control"] == "no-store"
    return response.json()


def test_watchlist_requires_sign_in(db, client_with_session):
    client = client_with_session(db)
    assert client.get(PATH).status_code == 401
    assert client.put(f"{PATH}/BHP", json={"target": None}).status_code == 401
    assert client.delete(f"{PATH}/BHP").status_code == 401


def test_accounts_manage_separate_lists_without_trades(client, save):
    save(make_user(Role.OPERATIONS, 2))
    assert items(client) == []
    watch(client, "bhp", "30")
    watch(client, "BHP", "32")
    sign_in(client, Role.OPERATIONS)
    assert items(client) == []
    watch(client)
    assert items(client)[0]["target"] is None
    assert client.delete(f"{PATH}/BHP").status_code == 204
    assert items(client) == []
    sign_in(client, Role.ANALYST)
    (entry,) = items(client)
    assert entry["ticker"] == "BHP"
    assert Decimal(entry["target"]["price"]) == 32
    assert client.get("/holdings").json() == []
    assert client.get("/trades/events").json()["total"] == 0


def test_unknown_security_and_invalid_targets_do_not_change_a_saved_target(client):
    assert client.put(f"{PATH}/ABC", json={"target": None}).status_code == 404
    watch(client, price="1")
    for invalid in ("-1", "0", "0.0000001", "1000000000000", "NaN", "Infinity", None):
        entry = {"target": {"price": invalid, "direction": "at_or_below"}}
        assert client.put(f"{PATH}/BHP", json=entry).status_code == 422
    for body in ({}, {"target": {"price": 1, "direction": "bad"}}, {"user_id": 2, "target": None}):
        assert client.put(f"{PATH}/BHP", json=body).status_code == 422
    assert Decimal(items(client)[0]["target"]["price"]) == 1


def test_latest_close_is_inclusive_and_targets_can_be_cleared(client, save):
    stock = make_security("AAA")
    stock.currency = "USD"
    save(stock, *closes(stock, {TODAY: "20", TODAY + timedelta(days=1): "40"}))
    watch(client)
    for direction in ("at_or_above", "at_or_below"):
        watch(client, "AAA", "20", direction)
        aaa, bhp = items(client)
        assert aaa["currency"] == "USD"
        assert aaa["status"] == "reached"
        assert aaa["price_date"] == str(TODAY)
        assert aaa["move_to_target"] is None
        assert bhp["status"] == "watching"
    watch(client, "AAA", "20.000001")
    assert items(client)[0]["status"] == "pending"
    watch(client, "AAA", "18", "at_or_below")
    assert Decimal(items(client)[0]["move_to_target"]) == Decimal("-0.1")
    watch(client, "AAA", "22")
    assert Decimal(items(client)[0]["move_to_target"]) == Decimal("0.1")
    watch(client, "AAA")
    assert items(client)[0]["status"] == "watching"
    assert items(client)[0]["target"] is None


def test_stale_and_missing_closes_do_not_trigger_targets(client, save):
    stock = make_security("CBA")
    save(stock, *closes(stock, {TODAY - timedelta(days=12): "30"}))
    watch(client, "CBA", "25")
    watch(client, "BHP", "1")
    rows = items(client)
    assert [r["price_status"] for r in rows] == ["missing", "stale"]
    assert all(r["status"] == "unavailable" and r["move_to_target"] is None for r in rows)
    save(*closes(stock, {TODAY: "27"}))
    assert items(client)[1]["status"] == "reached"


def test_target_needs_review_when_split_is_recorded_or_reversed(client, save):
    stock = make_security("CBA")
    save(stock, *closes(stock, {TODAY - timedelta(days=1): "40"}))
    watch(client, "CBA", "30", "at_or_below")
    split = save(
        StockSplit(security=stock, effective_date=TODAY, new_units=2, old_units=1, recorded_by_id=1)
    )
    (row,) = items(client)
    assert row["status"] == "review" and Decimal(row["close"]) == 20
    watch(client, "CBA", "20", "at_or_below")
    assert items(client)[0]["status"] == "reached"
    split.reversed_at = datetime.now(UTC)
    split.reversed_by_id = 1
    split.reversal_reason = "Incorrect date"
    save(split)
    assert items(client)[0]["status"] == "review"
