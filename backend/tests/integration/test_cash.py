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
    history = operations.get(f"/cash/history?as_of={SECOND}").json()
    assert history["closing"] == page["balances"][0]
    assert history["points"] == [
        {"date": str(FIRST), "balance": "-202.50", "change": "-202.50", "entries": 1},
        {"date": str(SECOND), "balance": "23.50", "change": "226.00", "entries": 3},
    ]
    assert history["cash_in"] == "226.00"
    assert history["cash_out"] == "202.50"
    assert history["net_change"] == "23.50"
    assert (
        operations.post(f"/income/{dividend['id']}/void", json={"reason": "Duplicate"}).status_code
        == 204
    )
    assert operations.get("/cash/balances").json()[0]["balance"] == "20.00"
    assert operations.get(f"/cash/history?as_of={SECOND}").json()["points"][-1]["entries"] == 2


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
    assert operations.get("/cash/history").json()["closing"] == aud
    history = operations.get("/cash/history?currency=USD").json()
    assert history["closing"] == usd
    assert history["cash_in"] == "23.50" and history["cash_out"] == "20.00"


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
    assert operations.get("/cash/history").json()["net_change"] == "-151.00"
    batch = operations.get("/trades/imports").json()["items"][0]
    reason = {"reason": "Wrong file", "revision": batch["revision"]}
    assert operations.post(f"/trades/imports/{batch['id']}/rollback", json=reason).is_success
    assert operations.get("/cash/balances").json() == []
    assert operations.get("/cash/history").json()["points"] == []


DEPOSIT = {"kind": "deposit", "currency": "AUD", "effective_date": str(FIRST), "amount": "100.00"}
WITHDRAW = {**DEPOSIT, "kind": "withdrawal", "amount": "20.00"}
VOID = {"reason": "Duplicate on statement"}


def test_cash_history_carries_forward_balances_and_uses_inclusive_dates(operations, save):
    bhp = make_security("BHP")
    save(bhp, buy(bhp, "1", "20", on=SECOND))
    assert operations.post("/cash", json=DEPOSIT).is_success
    assert operations.post("/cash", json={**WITHDRAW, "effective_date": str(SECOND)}).is_success
    assert operations.post("/cash", json={**DEPOSIT, "effective_date": "2026-02-08"}).is_success
    history = operations.get(f"/cash/history?date_from={SECOND}&as_of=2026-02-05").json()
    assert history["opening_balance"] == "100.00"
    assert history["cash_in"] == "0.00" and history["cash_out"] == "40.00"
    assert history["net_change"] == "-40.00"
    assert history["closing"]["balance"] == "60.00"
    assert history["points"][0] == {
        "date": str(SECOND),
        "entries": 2,
        "balance": "60.00",
        "change": "-40.00",
    }
    assert history["points"][-1]["date"] == "2026-02-05"
    assert history["points"][-1]["entries"] == 0

    quiet = operations.get("/cash/history?date_from=2026-02-04&as_of=2026-02-07").json()
    assert quiet["opening_balance"] == quiet["closing"]["balance"] == "60.00"
    assert quiet["net_change"] == "0.00"
    assert [(p["date"], p["entries"]) for p in quiet["points"]] == [
        ("2026-02-04", 0),
        ("2026-02-07", 0),
    ]
    one = operations.get("/cash/history?date_from=2026-02-05&as_of=2026-02-05").json()
    assert len(one["points"]) == 1
    assert operations.get("/cash/history?as_of=2026-01-01").json()["points"] == []


def test_cash_history_picks_an_active_currency_and_preserves_cents(operations, save):
    usd = make_security("ABC")
    usd.currency = "USD"
    save(usd)
    amount = "900719925474099.91"
    assert operations.post(
        "/cash", json={**DEPOSIT, "currency": "USD", "amount": amount}
    ).is_success
    history = operations.get(f"/cash/history?as_of={FIRST}&date_from=2026-02-01").json()
    assert history["currencies"] == ["AUD", "USD"]
    assert history["closing"]["currency"] == "USD"
    assert history["points"][0]["balance"] == "0.00"
    assert history["points"][-1]["balance"] == history["net_change"] == amount
    assert operations.get("/cash/history?currency=AUD").json()["points"] == []


def test_filtered_rows_keep_their_original_balances_and_same_day_order(operations, save):
    bhp = make_security("BHP")
    save(bhp, buy(bhp, "1", "25", on=SECOND))
    assert operations.post("/cash", json=DEPOSIT).is_success
    for transfer in ({**DEPOSIT, "amount": "5"}, WITHDRAW):
        assert operations.post("/cash", json={**transfer, "effective_date": str(SECOND)}).is_success
    params = {"currency": "AUD", "date_from": SECOND, "as_of": SECOND, "order": "asc"}
    page = operations.get("/cash", params=params).json()
    assert [(e["kind"], e["balance"]) for e in page["items"]] == [
        ("deposit", "105.00"),
        ("buy", "80.00"),
        ("withdrawal", "60.00"),
    ]
    for entry in page["items"]:
        result = operations.get("/cash", params={**params, "kind": entry["kind"]}).json()
        assert result["total"] == 1
        assert result["items"] == [entry]
        assert result["balances"] == page["balances"]


@pytest.mark.parametrize(
    ("sort", "indices"),
    [
        ("effective_date", [0, 1, 2]),
        ("amount", [2, 0, 1]),
        ("reference", [1, 2, 0]),
        ("kind", [0, 1, 2]),
        ("balance", [0, 2, 1]),
    ],
)
def test_cash_sorts_before_paging_with_a_stable_order(operations, sort, indices):
    ids = []
    for data, reference in [(DEPOSIT, "Z"), (DEPOSIT, "A"), (WITHDRAW, "B")]:
        response = operations.post("/cash", json={**data, "reference": reference})
        ids.append(response.json()["id"])
    for direction, expected in (("asc", indices), ("desc", reversed(indices))):
        for offset, index in enumerate(expected):
            params = {"sort": sort, "order": direction, "limit": 1, "offset": offset}
            page = operations.get("/cash", params=params).json()
            assert page["total"] == 3 and page["items"][0]["id"] == ids[index]


@pytest.mark.parametrize(
    "query",
    ["sort=id", "order=other", "currency=AU", "kind=trade", "kind=sell&transfers_only=true"],
)
def test_invalid_cash_filters_are_rejected(operations, query):
    assert operations.get("/cash?" + query).status_code == 422


def test_invalid_cash_windows_are_rejected(operations):
    for path in ("/cash", "/cash/history"):
        assert operations.get(path + "?as_of=2999-01-01").status_code == 422
        assert operations.get(path + f"?date_from={SECOND}&as_of={FIRST}").status_code == 422
    assert operations.get("/cash/history?currency=ZZZ").status_code == 422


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
    for path in ("/cash", "/cash/balances", "/cash/history"):
        assert client.get(path).status_code == 401
    sign_in(client, role)
    assert client.get("/cash").status_code == 200
    assert client.get("/cash/history").status_code == 200
    assert client.post("/cash", json=DEPOSIT).status_code == 403
    assert client.post("/cash/1/void", json=VOID).status_code == 403
