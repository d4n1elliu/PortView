import pytest

from app.models import Role
from factories import make_security, make_user, sign_in

BUY = "2026-02-02,BHP,BUY,10,20,2.50"
SELL = "2026-02-03,BHP,SELL,8,21,1"


@pytest.fixture
def operations(db, save, client_with_session):
    save(make_security("BHP"), make_security("CBA"), make_user(Role.OPERATIONS))
    client = client_with_session(db)
    sign_in(client, Role.OPERATIONS)
    return client


def upload(client, *rows, preview=False, **fields):
    content = "\n".join(("trade_date,ticker,side,quantity,price,fees", *rows))
    url = "/trades/import/preview" if preview else "/trades/import"
    return client.post(url, files={"file": ("test.csv", content, "text/csv")}, data=fields)


def test_preview_is_read_only_and_matches_normalised_trades(operations):
    client = operations
    assert upload(client, BUY).status_code == 201
    rows = ("2026-02-02,bhp,buy,10.0,20.00,2.5", SELL, SELL)
    preview = upload(client, *rows, preview=True).json()
    assert preview["buys"] == 0 and preview["sells"] == 1
    assert preview["fees"] == {"AUD": "1"}
    assert preview["rows"][0]["saved_matches"] == 1
    assert preview["rows"][2]["repeats_row"] == 3
    assert preview["errors"] == []
    assert client.get("/trades/imports").json()["total"] == 1
    assert upload(client, *rows).status_code == 409
    assert upload(client, *rows, review=preview["review"], keep="2").status_code == 409
    assert upload(client, *rows, review=preview["review"]).json() == {"imported": 1}
    assert client.get("/trades").json()["total"] == 2
    assert upload(client, *rows, preview=True).status_code == 409


def test_identical_fills_can_be_confirmed_and_stale_reviews_are_refused(operations):
    client = operations
    rows = (BUY, BUY)
    first = upload(client, *rows, preview=True, keep="3").json()
    assert first["buys"] == 2
    assert upload(client, BUY.replace("10,", "3,")).status_code == 201
    assert upload(client, *rows, keep="3", review=first["review"]).status_code == 409
    current = upload(client, *rows, preview=True, keep="3").json()
    assert upload(client, *rows, keep="3", review=current["review"]).json() == {"imported": 2}


def test_invalid_selection_and_empty_import_save_nothing(operations):
    client = operations
    assert upload(client, "bad", preview=True).status_code == 422
    preview = upload(client, SELL, preview=True).json()
    assert preview["errors"][0]["row"] == 2
    assert upload(client, SELL, review=preview["review"]).status_code == 422
    assert upload(client, BUY).status_code == 201
    review = upload(client, BUY, BUY, preview=True).json()["review"]
    assert upload(client, BUY, BUY, review=review).status_code == 409
    assert client.get("/trades/imports").json()["total"] == 1


def change(trade, **updates):
    fields = ("trade_date", "ticker", "side", "quantity", "price", "fees", "revision")
    return {**{key: trade[key] for key in fields}, "reason": "Broker correction", **updates}


def test_correct_and_rollback_keep_an_audit_trail(operations, db, save):
    from datetime import date

    from app.services.securities import find_by_ticker
    from factories import closes

    client = operations
    assert upload(client, BUY).status_code == 201
    trade = client.get("/trades").json()["items"][0]
    batch = client.get("/trades/imports").json()["items"][0]
    correct = f"/trades/{trade['id']}/correct"
    path = f"/trades/imports/{batch['id']}"
    reason = {"revision": 1, "reason": "Wrong portfolio"}
    assert client.post(correct, json=change(trade, reason="  ")).status_code == 422
    assert client.post(correct, json=change(trade, quantity="0")).status_code == 422
    assert client.post(correct, json=change(trade, trade_date="2999-01-01")).status_code == 422
    updated = client.post(correct, json=change(trade, ticker="CBA", quantity="12", fees="3")).json()
    assert updated["revision"] == 2 and updated["ticker"] == "CBA"
    assert client.post(correct, json=change(trade, price="40")).status_code == 409
    assert client.post(path + "/rollback", json=reason).status_code == 409
    assert client.get("/holdings").json()[0]["cost_basis"] == "243.00"
    save(*closes(find_by_ticker(db, "CBA"), {date(2026, 2, 3): "22"}))
    assert client.get("/portfolio/history").json()[0]["market_value"] == "264.00"
    reason["revision"] = 2
    assert client.post(path + "/rollback", json=reason).json()["rolled_back_at"]
    assert client.post(path + "/rollback", json=reason).status_code == 409
    assert client.post(correct, json=change(updated, price="40")).status_code == 409
    assert client.get("/trades").json()["total"] == 0
    assert len(client.get("/trades/export").text.splitlines()) == 1
    assert client.get("/holdings?include_closed=true").json() == []
    assert client.get("/portfolio/history").json() == []
    assert client.get("/portfolio/performance").json()["growth"] == []
    assert client.get(path + "/trades").json()[0]["ticker"] == "CBA"
    events = client.get("/trades/events").json()["items"]
    assert [e["action"] for e in events] == ["rollback", "correction", "import"]
    assert events[0]["actor"] == "Test operations" and events[0]["reason"] == "Wrong portfolio"
    assert events[1]["before"]["ticker"] == "BHP" and events[1]["after"]["ticker"] == "CBA"
    assert upload(client, BUY).status_code == 201
    assert client.get("/trades/imports").json()["total"] == 2


def test_rollback_and_corrections_must_cover_later_sales(operations):
    client = operations
    upload(client, BUY)
    batch = client.get("/trades/imports").json()["items"][0]
    trade = client.get("/trades").json()["items"][0]
    upload(client, SELL)
    for update in (
        {"quantity": "7"},
        {"ticker": "CBA"},
        {"trade_date": "2026-02-04"},
        {"side": "SELL"},
    ):
        response = client.post(f"/trades/{trade['id']}/correct", json=change(trade, **update))
        assert response.status_code == 409 and "short" in response.json()["detail"]
    response = client.post(
        f"/trades/imports/{batch['id']}/rollback", json={"reason": "Incorrect file", "revision": 1}
    )
    assert response.status_code == 409 and "8 units" in response.json()["detail"]
    assert client.get("/trades/events").json()["total"] == 2
    assert client.get("/holdings").json()[0]["quantity"] == "2.000000"


@pytest.mark.parametrize("role", [Role.ANALYST, Role.PORTFOLIO_MANAGER])
def test_ledger_writes_require_operations(db, save, client_with_session, role):
    save(make_user(role))
    client = client_with_session(db)
    sign_in(client, role)
    assert upload(client, BUY, preview=True).status_code == 403
    for path in ("/trades/1/correct", "/trades/imports/1/rollback"):
        assert client.post(path, json={}).status_code == 403
