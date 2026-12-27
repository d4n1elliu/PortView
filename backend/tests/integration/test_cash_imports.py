from datetime import date

import pytest

from app.models import Role
from factories import buy, make_security, make_user, sign_in

HEADER = "effective_date,kind,currency,amount,reference"
OPENING = "2026-02-02,deposit,AUD,100,Opening"
DRAW = "2026-02-03,withdrawal,AUD,25,Transfer"
USD = "2026-02-02,deposit,USD,10,Opening"
CHANGE = {"revision": 1, "reason": "Wrong statement"}


@pytest.fixture
def operations(db, save, client_with_session):
    save(make_user(Role.OPERATIONS))
    client = client_with_session(db)
    sign_in(client, Role.OPERATIONS)
    return client


def upload(client, *rows, confirm=False, name="cash.csv", **fields):
    content = "\n".join((HEADER, *rows))
    path = "/cash/import" if confirm else "/cash/import/preview"
    return client.post(path, files={"file": (name, content, "text/csv")}, data=fields)


def preview(client, *rows):
    response = upload(client, *rows)
    assert response.status_code == 200, response.text
    return response.json()


def commit(client, *rows):
    checked = preview(client, *rows)
    response = upload(client, *rows, confirm=True, review=checked["review"])
    assert response.status_code == 201, response.text
    return response.json()["imported"]


def test_preview_skips_saved_and_repeated_rows_without_writing(operations, save):
    client = operations
    security = make_security("INTL")
    security.currency = "USD"
    save(security)
    saved = client.post(
        "/cash",
        json={
            "kind": "deposit",
            "effective_date": "2026-02-02",
            "currency": "AUD",
            "amount": "100.00",
            "reference": "Opening",
        },
    ).json()
    rows = (
        OPENING,
        DRAW,
        "",
        "2026-02-03,WITHDRAWAL,aud,25.00, Transfer ",
        USD,
        OPENING.replace("Opening", "Second"),
    )
    checked = preview(client, *rows)
    assert checked["rows"][0]["saved_id"] == saved["id"]
    assert checked["rows"][2]["repeats_row"] == 3
    assert checked["errors"] == []
    assert checked["balances"] == [
        {
            "currency": "AUD",
            "before": "100.00",
            "deposits": "100.00",
            "withdrawals": "25.00",
            "after": "175.00",
        },
        {
            "currency": "USD",
            "before": "0.00",
            "deposits": "10.00",
            "withdrawals": "0.00",
            "after": "10.00",
        },
    ]
    assert client.get("/cash/imports").json()["total"] == 0
    assert client.get("/cash").json()["total"] == client.get("/trades/events").json()["total"] == 1
    assert upload(client, *rows, confirm=True, review=checked["review"]).json() == {"imported": 3}
    assert upload(client, *rows, name="renamed.csv").status_code == 409
    repeated = preview(client, DRAW, OPENING)
    assert all(row["saved_id"] for row in repeated["rows"])
    assert repeated["balances"] == []
    assert upload(client, DRAW, OPENING, confirm=True, review=repeated["review"]).status_code == 409
    batch = client.get("/cash/imports").json()["items"][0]
    assert batch["row_count"] == 3 and batch["file_name"] == "cash.csv"
    assert client.get("/trades/imports").json()["total"] == 0
    batch_id = batch["id"]
    imported = client.get(f"/cash/imports/{batch_id}/transfers").json()
    assert [row["import_row"] for row in imported] == [3, 6, 7]
    assert all(row["voided_at"] is None for row in imported)
    page = client.get("/cash").json()
    assert [b["balance"] for b in page["balances"]] == ["175.00", "10.00"]
    assert sum(entry["import_batch_id"] == batch_id for entry in page["items"]) == 3
    event = client.get("/trades/events").json()["items"][0]
    assert event["action"] == "import_cash" and event["entity_id"] == batch_id
    assert event["after"] == {"file": "cash.csv", "transfers": 3, "skipped": 2}


def test_invalid_or_unreviewed_files_are_atomic(operations):
    client = operations
    assert upload(client, OPENING, name="statement.txt").status_code == 400
    invalid = upload(client, OPENING, USD, "bad,trade,AUD,-1,")
    assert invalid.status_code == 422
    assert [error["row"] for error in invalid.json()["errors"]] == [3, 4, 4, 4]
    token = preview(client, OPENING)["review"]
    assert upload(client, OPENING, confirm=True).status_code == 422
    assert upload(client, OPENING, DRAW, confirm=True, review=token).status_code == 409
    assert upload(client, OPENING, confirm=True, review="x" * 64).status_code == 409
    assert client.get("/cash").json()["total"] == 0
    assert client.get("/cash/imports").json()["total"] == 0
    assert client.get("/trades/events").json()["total"] == 0


def test_preview_rechecks_relevant_activity_even_if_the_current_balance_is_unchanged(operations):
    client = operations
    review = preview(client, OPENING)["review"]
    assert commit(client, "2026-02-02,deposit,AUD,25,Other", DRAW) == 2
    result = upload(client, OPENING, confirm=True, review=review)
    assert result.status_code == 409 and "Preview" in result.json()["detail"]
    assert client.get("/cash").json()["total"] == 2
    assert commit(client, OPENING) == 1


def test_withdrawals_require_funds_in_the_same_currency_on_every_close(operations, save):
    client = operations
    bhp = make_security("BHP")
    usd = make_security("INTL")
    usd.currency = "USD"
    save(bhp, usd, buy(bhp, "8", "10", "2", date(2026, 2, 4)))
    rows = (DRAW, OPENING, USD, "2026-02-05,deposit,AUD,1000,Later")
    checked = preview(client, *rows)
    assert checked["balances"][0]["after"] == "993.00"
    (error,) = checked["errors"]
    assert error["row"] == 2 and "AUD shortfall of 7.00 on 2026-02-04" in error["message"]
    assert upload(client, *rows, confirm=True, review=checked["review"]).status_code == 422
    assert client.get("/cash?transfers_only=true").json()["total"] == 0
    assert commit(client, *rows, "2026-02-04,deposit,AUD,7,Fees") == 5
    assert client.get("/cash/balances").json()[0]["first_shortfall_on"] is None


def test_same_day_closing_balances_and_rollback_are_independent_of_file_order(operations):
    client = operations
    rows = (DRAW, OPENING.replace("02-02", "02-03"))
    assert commit(client, *rows) == 2
    batch = client.get("/cash/imports").json()["items"][0]
    path = f"/cash/imports/{batch['id']}"
    assert client.post(path + "/rollback", json={**CHANGE, "reason": " "}).status_code == 422
    result = client.post(path + "/rollback", json=CHANGE).json()
    assert result["rolled_back_at"] and result["revision"] == 2
    assert client.post(path + "/rollback", json=CHANGE).status_code == 409
    assert client.get("/cash/balances").json() == []
    history = client.get(path + "/transfers").json()
    assert len(history) == 2 and all(row["voided_at"] for row in history)
    assert commit(client, *rows) == 2
    assert client.get("/cash/imports?limit=1&offset=1").json()["items"] == [result]
    assert client.get("/cash/imports").json()["total"] == 2


def test_backdated_funding_clears_cash_issue_and_cannot_be_removed_when_needed(operations, save):
    client = operations
    bhp, intl = make_security("BHP"), make_security("INTL")
    intl.currency = "USD"
    save(bhp, intl, buy(bhp, "5", "20", on=date(2026, 2, 3)))
    quality = "/portfolio/data-quality"
    assert client.get(quality).json()["issues"][0]["kind"] == "cash_shortfall"
    assert commit(client, OPENING, USD) == 2
    assert all(i["kind"] != "cash_shortfall" for i in client.get(quality).json()["issues"])
    batch = client.get("/cash/imports").json()["items"][0]
    path = f"/cash/imports/{batch['id']}"
    assert commit(client, "2026-02-04,deposit,AUD,100,Later") == 1
    result = client.post(path + "/rollback", json=CHANGE)
    assert result.status_code == 409
    assert "AUD shortfall of 100.00 on 2026-02-03" in result.json()["detail"]
    assert all(row["voided_at"] is None for row in client.get(path + "/transfers").json())
    assert client.get("/trades/events").json()["total"] == 2
    assert commit(client, "2026-02-02,deposit,AUD,100,Replacement") == 1
    assert client.post(path + "/rollback", json=CHANGE).is_success
    balances = client.get("/cash/balances").json()
    assert [(b["currency"], b["balance"]) for b in balances] == [("AUD", "100.00")]


def test_rollback_respects_individual_voids_and_preserves_the_replacement(operations):
    client = operations
    assert commit(client, OPENING, DRAW, DRAW) == 2
    batch = client.get("/cash/imports").json()["items"][0]
    path = f"/cash/imports/{batch['id']}"
    deposit, withdrawal = client.get(path + "/transfers").json()
    assert client.post(f"/cash/{deposit['id']}/void", json={"reason": "Error"}).status_code == 409
    void = f"/cash/{withdrawal['id']}/void"
    assert client.post(void, json={"reason": "Wrong date"}).status_code == 204
    assert client.post(path + "/rollback", json=CHANGE).status_code == 409
    revision = client.get("/cash/imports").json()["items"][0]["revision"]
    assert revision == 2
    assert commit(client, "2026-02-02,deposit,AUD,75,Separate", DRAW) == 2
    assert client.post(path + "/rollback", json={**CHANGE, "revision": revision}).is_success
    assert client.get("/cash/balances").json()[0]["balance"] == "50.00"
    assert client.post(void, json={"reason": "Already voided"}).status_code == 409
    rollback, _, voided, original = client.get("/trades/events").json()["items"]
    assert rollback["action"] == "rollback_cash"
    assert rollback["reason"] == CHANGE["reason"]
    assert rollback["before"] == {"file": "cash.csv", "transfers": 1}
    assert voided["before"]["row"] == 3
    assert voided["before"]["import_id"] == original["entity_id"] == rollback["entity_id"]


def test_cash_and_trade_history_cannot_rollback_each_other(operations, save):
    client = operations
    save(make_security("BHP"))
    assert commit(client, OPENING) == 1
    trades = "trade_date,ticker,side,quantity,price\n2026-02-02,BHP,BUY,1,10"
    response = client.post("/trades/import", files={"file": ("trades.csv", trades)})
    assert response.status_code == 201
    cash_id = client.get("/cash/imports").json()["items"][0]["id"]
    trade_id = client.get("/trades/imports").json()["items"][0]["id"]
    assert cash_id != trade_id
    for kind, wrong_id in (("cash", trade_id), ("trades", cash_id)):
        assert client.get(f"/{kind}/imports").json()["total"] == 1
        assert client.post(f"/{kind}/imports/{wrong_id}/rollback", json=CHANGE).status_code == 404
    assert client.get("/cash/balances").json()[0]["balance"] == "90.00"


@pytest.mark.parametrize("role", [Role.ANALYST, Role.PORTFOLIO_MANAGER])
def test_readers_cannot_preview_import_or_rollback_cash(db, save, client_with_session, role):
    save(make_user(role))
    client = client_with_session(db)
    assert client.get("/cash/imports").status_code == 401
    assert client.get("/cash/imports/1/transfers").status_code == 401
    assert upload(client, OPENING).status_code == 401
    sign_in(client, role)
    assert client.get("/cash/imports").status_code == 200
    assert upload(client, OPENING).status_code == 403
    assert upload(client, OPENING, confirm=True, review="x" * 64).status_code == 403
    assert client.post("/cash/imports/1/rollback", json=CHANGE).status_code == 403
