from datetime import date

import pytest

from app.models import Role, StockSplit
from factories import buy, make_security, make_user, sell, sign_in

FIRST = date(2026, 2, 2)
SECOND = date(2026, 2, 3)


@pytest.fixture
def operations(db, save, client_with_session):
    save(make_user(Role.OPERATIONS))
    client = client_with_session(db)
    sign_in(client, Role.OPERATIONS)
    return client


def test_cash_follows_fees_splits_and_active_payments(operations, save):
    bhp = make_security("BHP")
    save(
        bhp,
        buy(bhp, "10", "20", "2.50", FIRST),
        StockSplit(security=bhp, effective_date=SECOND, new_units=2, old_units=1, recorded_by_id=1),
        sell(bhp, "20", "11", "1", SECOND),
    )
    payment = {"ticker": "BHP", "paid_on": str(SECOND), "amount": "3.50"}
    dividend = operations.post("/income", json={**payment, "kind": "dividend"}).json()
    assert operations.post("/income", json={**payment, "kind": "distribution"}).status_code == 201
    assert operations.get(f"/cash?as_of={FIRST}").json()["items"][0]["amount"] == "-202.50"
    page = operations.get("/cash?limit=2&offset=1").json()
    assert page["total"] == 4
    assert [(e["kind"], e["balance"]) for e in page["items"]] == [
        ("dividend", "20.00"),
        ("sell", "16.50"),
    ]
    assert page["balances"] == [
        {
            "currency": "AUD",
            "trade_cash": "16.50",
            "income": "7.00",
            "balance": "23.50",
            "deposits": "0.00",
            "withdrawals": "0.00",
            "first_shortfall_on": str(FIRST),
            "oversold": False,
        }
    ]
    assert (
        operations.post(f"/income/{dividend['id']}/void", json={"reason": "Duplicate"}).status_code
        == 204
    )
    assert operations.get("/cash/balances").json()[0]["balance"] == "20.00"


def test_cash_keeps_currencies_separate_and_caps_legacy_oversells(operations, save):
    a, b = make_security("BHP"), make_security("ABC")
    b.currency = "USD"
    save(a, b, buy(a, "1", "2.005"), buy(b, "2", "10"), sell(b, "4", "12", "1"))
    page = operations.get("/cash?currency=USD").json()
    assert page["currencies"] == ["AUD", "USD"]
    assert [e["amount"] for e in page["items"]] == ["23.50", "-20.00"]
    aud, usd = page["balances"]
    assert aud["balance"] == "-2.01" and not aud["oversold"]
    assert usd["balance"] == "3.50" and usd["oversold"]
    assert usd["first_shortfall_on"] is None


def test_trade_corrections_and_rollback_replace_cash_flows(operations, save):
    save(make_security("BHP"))
    csv = "trade_date,ticker,side,quantity,price,fees\n2026-02-02,BHP,BUY,10,20,1"
    assert (
        operations.post("/trades/import", files={"file": ("test.csv", csv, "text/csv")}).status_code
        == 201
    )
    trade = operations.get("/trades").json()["items"][0]
    fields = ("trade_date", "ticker", "side", "quantity", "price", "fees", "revision")
    correction = {key: trade[key] for key in fields}
    correction.update(price="15", reason="Wrong price")
    assert operations.post(f"/trades/{trade['id']}/correct", json=correction).status_code == 200
    assert operations.get("/cash/balances").json()[0]["balance"] == "-151.00"
    batch = operations.get("/trades/imports").json()["items"][0]
    reason = {"reason": "Wrong file", "revision": batch["revision"]}
    assert operations.post(f"/trades/imports/{batch['id']}/rollback", json=reason).is_success
    assert operations.get("/cash/balances").json() == []
