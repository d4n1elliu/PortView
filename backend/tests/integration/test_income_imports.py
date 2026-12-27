from datetime import date

import pytest

from app.models import CashTransfer, Role
from factories import buy, make_security, make_user, sell, sign_in

HEADER = "ticker,paid_on,kind,amount,currency"
DIVIDEND = "BHP,2025-01-06,dividend,12.30,AUD"
DISTRIBUTION = "BHP,2025-01-07,distribution,3.25,AUD"
PAYMENT = {"ticker": "BHP", "paid_on": "2025-01-06", "kind": "dividend", "amount": "12.30"}
CHANGE = {"revision": 1, "reason": "Incorrect statement"}
VOID = {"reason": "Incorrect payment"}
OPEN = date(2025, 1, 2)


@pytest.fixture
def operations(db, save, client_with_session):
    owner, stock = save(make_user(Role.OPERATIONS), make_security("BHP"))
    save(
        buy(stock, "5", "20", on=OPEN),
        CashTransfer(
            effective_date=OPEN,
            kind="deposit",
            currency="AUD",
            amount=100,
            reference="Opening",
            recorded_by=owner,
        ),
    )
    client = client_with_session(db)
    sign_in(client, Role.OPERATIONS)
    return client


def upload(client, *rows, confirm=False, name="income.csv", **fields):
    path = "/income/import" if confirm else "/income/import/preview"
    content = "\n".join((HEADER, *rows))
    return client.post(path, files={"file": (name, content, "text/csv")}, data=fields)


def preview(client, *rows):
    response = upload(client, *rows)
    assert response.status_code == 200, response.text
    return response.json()


def commit(client, *rows):
    checked = preview(client, *rows)
    response = upload(client, *rows, confirm=True, review=checked["review"])
    assert response.status_code == 201, response.text
    assert response.json()["imported"] == sum(
        not row["saved_id"] and not row["repeats_row"] for row in checked["rows"]
    )
    return client.get("/income/imports").json()["items"][0]


def test_preview_skips_saved_and_repeated_payments_and_keeps_currencies_separate(operations, save):
    client = operations
    usd = make_security("INTL")
    usd.currency = "USD"
    save(usd, buy(usd, "1", "10", on=OPEN), sell(usd, "1", "10", on=date(2025, 1, 3)))
    manual = client.post("/income", json=PAYMENT).json()
    rows = (
        DIVIDEND,
        "",
        DISTRIBUTION,
        " bhp ,2025-01-07,Distribution,3.25,aud",
        "INTL,2025-01-10,dividend,2.45,USD",
        "BHP,2025-01-02,dividend,5,",
    )
    checked = preview(client, *rows)
    assert checked["rows"][0]["saved_id"] == manual["id"]
    assert checked["rows"][2]["repeats_row"] == 4
    assert checked["totals"] == [
        {"currency": "AUD", "dividends": "5.00", "distributions": "3.25", "total": "8.25"},
        {"currency": "USD", "dividends": "2.45", "distributions": "0", "total": "2.45"},
    ]
    assert client.get("/income/imports").json()["total"] == 0
    assert (
        client.get("/income").json()["total"] == client.get("/trades/events").json()["total"] == 1
    )
    batch = commit(client, *rows)
    assert batch["row_count"] == 3 and batch["file_name"] == "income.csv"
    saved = client.get(f"/income/imports/{batch['id']}/payments").json()
    assert [p["import_row"] for p in saved] == [4, 6, 7]
    assert all(p["import_batch_id"] == batch["id"] and not p["voided_at"] for p in saved)
    assert client.get("/holdings/INTL").json()["cash_income"] == "2.45"
    assert client.get("/holdings/BHP").json()["cash_income"] == "20.55"
    assert [b["income"] for b in client.get("/cash/balances").json()] == ["20.55", "2.45"]
    report = client.get("/income/analytics?year=2025").json()
    assert [c["total"] for c in report["currencies"]] == ["20.55", "2.45"]
    event = client.get("/trades/events").json()["items"][0]
    assert event["action"] == "import_income" and event["entity_id"] == batch["id"]
    assert event["after"] == {"file": "income.csv", "payments": 3, "skipped": 2}
    assert upload(client, *rows, name="renamed.csv").status_code == 409
    repeat = preview(client, DISTRIBUTION, DIVIDEND)
    assert repeat["totals"] == []
    assert (
        upload(client, DISTRIBUTION, DIVIDEND, confirm=True, review=repeat["review"]).status_code
        == 409
    )


def test_requires_a_reviewed_valid_file_and_active_purchases(operations, save):
    client = operations
    save(make_security("AAA"))
    assert upload(client, DIVIDEND, name="file.pdf").status_code == 400
    response = upload(
        client, DIVIDEND, DIVIDEND.replace("01-06", "01-01"), DIVIDEND.replace("BHP", "AAA")
    )
    assert response.status_code == 422
    assert [(e["row"], e["column"]) for e in response.json()["errors"]] == [
        (3, "paid_on"),
        (4, "paid_on"),
    ]
    review = preview(client, DIVIDEND)["review"]
    assert upload(client, DIVIDEND, confirm=True).status_code == 422
    assert upload(client, DIVIDEND, DISTRIBUTION, confirm=True, review=review).status_code == 409
    assert (
        upload(client, DIVIDEND, "ZZZ,bad,other,-1,", confirm=True, review=review).status_code
        == 422
    )
    assert client.get("/income").json()["total"] == 0
    assert client.get("/income/imports").json()["total"] == 0
    assert client.get("/trades/events").json()["total"] == 0


def test_rechecks_duplicates_and_purchases_before_confirmation(operations):
    client = operations
    review = preview(client, DIVIDEND, DISTRIBUTION)["review"]
    manual = client.post("/income", json=PAYMENT).json()
    assert upload(client, DIVIDEND, DISTRIBUTION, confirm=True, review=review).status_code == 409
    assert client.get("/income").json()["total"] == 1
    assert client.post(f"/income/{manual['id']}/void", json=VOID).status_code == 204
    trade = client.get("/trades").json()["items"][0]
    assert client.post(f"/trades/{trade['id']}/void", json=CHANGE).status_code == 204
    assert upload(client, DIVIDEND, DISTRIBUTION, confirm=True, review=review).status_code == 422
    assert client.get("/income/imports").json()["total"] == 0


def test_rollback_keeps_original_rows_and_preserves_replacements(operations):
    client = operations
    batch = commit(client, DIVIDEND, DISTRIBUTION)
    path = f"/income/imports/{batch['id']}"
    payments = client.get(path + "/payments").json()
    assert client.post(path + "/rollback", json={**CHANGE, "reason": " "}).status_code == 422
    assert client.post(f"/income/{payments[0]['id']}/void", json=VOID).status_code == 204
    assert client.post(path + "/rollback", json=CHANGE).status_code == 409
    replacement = client.post("/income", json=PAYMENT).json()
    assert replacement["import_batch_id"] is None
    assert upload(client, DIVIDEND, DISTRIBUTION).status_code == 409
    revised = client.get("/income/imports").json()["items"][0]
    assert revised["revision"] == 2
    response = client.post(path + "/rollback", json={**CHANGE, "revision": 2})
    assert response.status_code == 200
    assert response.json()["revision"] == 3 and response.json()["rolled_back_at"]
    assert client.post(path + "/rollback", json=CHANGE).status_code == 409
    rows = client.get(path + "/payments").json()
    assert all(p["voided_at"] for p in rows)
    assert rows[1]["voided_at"] == response.json()["rolled_back_at"]
    assert client.get("/income").json()["items"] == [replacement]
    assert client.get("/cash/balances").json()[0]["income"] == "12.30"
    assert client.get("/holdings/BHP").json()["cash_income"] == "12.30"
    rollback, _, voided, original = client.get("/trades/events").json()["items"]
    assert rollback["action"] == "rollback_income" and rollback["reason"] == CHANGE["reason"]
    assert rollback["before"] == {"file": "income.csv", "payments": 1}
    assert voided["before"]["import_batch_id"] == original["entity_id"] == rollback["entity_id"]
    assert voided["before"]["import_row"] == 2
    assert commit(client, DIVIDEND, DISTRIBUTION)["row_count"] == 1
    assert client.get("/income/imports?limit=1&offset=1").json()["items"] == [response.json()]


def test_income_reversals_protect_funded_closes_and_reject_partial_rollback(operations):
    client = operations
    batch = commit(client, DIVIDEND, DISTRIBUTION)
    path = f"/income/imports/{batch['id']}"
    withdrawal = {
        "effective_date": "2025-01-08",
        "currency": "AUD",
        "amount": "15",
        "kind": "withdrawal",
    }
    assert client.post("/cash", json=withdrawal).status_code == 201
    deposit = {**withdrawal, "kind": "deposit", "effective_date": "2025-01-09"}
    assert client.post("/cash", json=deposit).status_code == 201
    rows = client.get(path + "/payments").json()
    assert client.post(f"/income/{rows[0]['id']}/void", json=VOID).status_code == 409
    rejected = client.post(path + "/rollback", json=CHANGE)
    assert (
        rejected.status_code == 409
        and "AUD shortfall of 15.00 on 2025-01-08" in rejected.json()["detail"]
    )
    assert client.get(path + "/payments").json() == rows
    assert client.get("/trades/events").json()["total"] == 3
    assert client.post("/cash", json={**deposit, "effective_date": "2025-01-08"}).is_success
    assert client.post(path + "/rollback", json=CHANGE).status_code == 200
    assert client.get("/income").json()["total"] == 0
    assert client.get("/cash/balances").json()[0]["balance"] == "15.00"


def test_batch_types_are_isolated_and_required_trades_cannot_be_removed(operations, save):
    client = operations
    save(make_security("CBA"))
    trade_csv = "trade_date,ticker,side,quantity,price\n2025-01-02,CBA,BUY,1,10"
    cash_csv = "kind,effective_date,amount,currency\ndeposit,2025-01-02,10,AUD"
    assert client.post("/trades/import", files={"file": ("trade.csv", trade_csv)}).is_success
    files = {"file": ("cash.csv", cash_csv)}
    review = client.post("/cash/import/preview", files=files).json()["review"]
    assert client.post("/cash/import", files=files, data={"review": review}).is_success
    income = commit(client, DIVIDEND.replace("BHP", "CBA"))
    for kind in ("cash", "trades"):
        listing = client.get(f"/{kind}/imports").json()
        assert listing["total"] == 1
        other_id = listing["items"][0]["id"]
        assert client.post(f"/income/imports/{other_id}/rollback", json=CHANGE).status_code == 404
        assert (
            client.post(f"/{kind}/imports/{income['id']}/rollback", json=CHANGE).status_code == 404
        )
    assert client.get("/income/imports").json()["total"] == 1
    assert client.get("/income").json()["total"] == 1
    trade_id = client.get("/trades/imports").json()["items"][0]["id"]
    remove_trades = f"/trades/imports/{trade_id}/rollback"
    assert client.post(remove_trades, json=CHANGE).status_code == 409
    assert client.post(f"/income/imports/{income['id']}/rollback", json=CHANGE).is_success
    assert client.post(remove_trades, json=CHANGE).is_success


def test_rolling_back_an_individually_voided_batch_releases_the_file(operations):
    client = operations
    batch = commit(client, DIVIDEND)
    payment = client.get("/income").json()["items"][0]
    assert client.post(f"/income/{payment['id']}/void", json=VOID).status_code == 204
    assert upload(client, DIVIDEND).status_code == 409
    assert client.post(
        f"/income/imports/{batch['id']}/rollback", json={**CHANGE, "revision": 2}
    ).is_success
    assert commit(client, DIVIDEND)["row_count"] == 1


@pytest.mark.parametrize("role", [Role.ANALYST, Role.PORTFOLIO_MANAGER])
def test_only_operations_can_upload_or_roll_back_income(db, save, client_with_session, role):
    save(make_user(role))
    client = client_with_session(db)
    assert client.get("/income/imports").status_code == 401
    assert client.get("/income/imports/1/payments").status_code == 401
    assert upload(client, DIVIDEND).status_code == 401
    sign_in(client, role)
    assert client.get("/income/imports").status_code == 200
    assert upload(client, DIVIDEND).status_code == 403
    assert upload(client, DIVIDEND, confirm=True, review="x" * 64).status_code == 403
    assert client.post("/income/imports/1/rollback", json=CHANGE).status_code == 403
