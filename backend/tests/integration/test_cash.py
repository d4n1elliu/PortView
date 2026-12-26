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


DEPOSIT = {"kind": "deposit", "currency": "AUD", "effective_date": str(FIRST), "amount": "100.00"}
WITHDRAW = {**DEPOSIT, "kind": "withdrawal", "amount": "20.00"}
VOID = {"reason": "Duplicate on statement"}


def test_transfers_work_before_first_trade_and_keep_audit_history(operations):
    client = operations
    assert client.get("/cash").json()["currencies"] == ["AUD"]
    assert client.get("/cash/balances").json() == []
    deposit = client.post("/cash", json=DEPOSIT)
    assert deposit.status_code == 201
    assert client.post("/cash", json={**DEPOSIT, "reference": "  "}).status_code == 409
    assert client.post("/cash", json={**DEPOSIT, "reference": " Second "}).status_code == 201
    withdrawal = client.post("/cash", json=WITHDRAW).json()
    page = client.get("/cash?limit=1").json()
    assert page["total"] == 3
    assert page["items"][0]["amount"] == "-20.00"
    assert page["items"][0]["balance"] == "180.00"
    assert page["balances"][0]["deposits"] == "200.00"
    assert page["balances"][0]["withdrawals"] == "20.00"
    path = f"/cash/{withdrawal['id']}/void"
    assert client.post(path, json={"reason": " "}).status_code == 422
    assert client.post(path, json=VOID).status_code == 204
    assert client.post(path, json=VOID).status_code == 409
    assert client.post("/cash/99999999/void", json=VOID).status_code == 404
    assert client.get("/cash/balances").json()[0]["balance"] == "200.00"
    events = client.get("/trades/events").json()
    assert events["total"] == 4
    void, recorded, other, original = events["items"]
    assert [e["action"] for e in events["items"]] == [
        "void_cash",
        "withdrawal",
        "deposit",
        "deposit",
    ]
    assert void["before"] == recorded["after"] == withdrawal
    assert void["reason"] == VOID["reason"]
    assert other["after"]["reference"] == "Second"
    assert original["after"] == deposit.json()
    assert client.post("/cash", json=WITHDRAW).status_code == 201


def test_backdated_withdrawal_and_void_must_cover_later_closes(operations, save):
    bhp = make_security("BHP")
    save(bhp, buy(bhp, "9", "10", on=SECOND))
    assert operations.get("/cash/balances").json()[0]["first_shortfall_on"] == str(SECOND)
    first = operations.post("/cash", json=DEPOSIT).json()
    later = {**DEPOSIT, "effective_date": "2026-02-04"}
    assert operations.post("/cash", json=later).status_code == 201
    response = operations.post("/cash", json=WITHDRAW)
    assert response.status_code == 409 and str(SECOND) in response.json()["detail"]
    assert operations.post(f"/cash/{first['id']}/void", json=VOID).status_code == 409
    assert operations.post("/cash", json={**WITHDRAW, "amount": "10"}).status_code == 201
    past = operations.get(f"/cash?as_of={SECOND}&transfers_only=true").json()
    assert past["total"] == 2
    assert [e["kind"] for e in past["items"]] == ["withdrawal", "deposit"]
    assert past["balances"][0]["balance"] == "0.00"
    assert past["balances"][0]["first_shortfall_on"] is None
    assert operations.get("/cash/balances").json()[0]["balance"] == "100.00"


def test_withdrawals_cannot_use_later_deposits_or_other_currencies(operations, save):
    b = make_security("ABC")
    b.currency = "USD"
    save(b)
    operations.post("/cash", json={**DEPOSIT, "currency": "USD"})
    later = {**DEPOSIT, "effective_date": str(SECOND)}
    deposit = operations.post("/cash", json=later).json()
    assert operations.post("/cash", json=WITHDRAW).status_code == 409
    assert operations.post(f"/cash/{deposit['id']}/void", json=VOID).status_code == 204
    assert operations.get("/cash/balances").json()[0]["currency"] == "USD"


def test_same_day_funding_and_income_leave_investment_returns_unchanged(operations, save):
    from factories import closes

    bhp = make_security("BHP")
    save(bhp, buy(bhp, "10", "10", on=FIRST), *closes(bhp, {FIRST: "10", SECOND: "11"}))
    payment = {"ticker": "BHP", "kind": "dividend", "paid_on": str(SECOND), "amount": "2"}
    assert operations.post("/income", json=payment).status_code == 201
    path = "/portfolio/performance?basis=total"
    before = operations.get(path).json()
    assert operations.post("/cash", json=DEPOSIT).status_code == 201
    assert (
        operations.post(
            "/cash", json={**WITHDRAW, "amount": "2", "effective_date": str(SECOND)}
        ).status_code
        == 201
    )
    page = operations.get("/cash?transfers_only=true").json()
    assert page["balances"][0]["balance"] == "0.00"
    assert [e["balance"] for e in page["items"]] == ["0.00", "100.00"]
    assert operations.get(path).json() == before


def test_reject_invalid_transfers(operations):
    for changes in (
        {"amount": "0"},
        {"amount": "-1"},
        {"amount": "1.001"},
        {"kind": "dividend"},
        {"currency": "ZZZ"},
        {"reference": "x" * 101},
        {"effective_date": "2999-01-01"},
        {"recorded_by_id": 2},
    ):
        assert operations.post("/cash", json={**DEPOSIT, **changes}).status_code == 422
    assert operations.get("/cash?as_of=2999-01-01").status_code == 422
    assert operations.get("/cash").json()["total"] == 0


@pytest.mark.parametrize("role", [Role.ANALYST, Role.PORTFOLIO_MANAGER])
def test_only_operations_can_change_cash(db, save, client_with_session, role):
    save(make_user(role))
    client = client_with_session(db)
    for path in ("/cash", "/cash/balances"):
        assert client.get(path).status_code == 401
    sign_in(client, role)
    assert client.get("/cash").status_code == 200
    assert client.post("/cash", json=DEPOSIT).status_code == 403
    assert client.post("/cash/1/void", json=VOID).status_code == 403
