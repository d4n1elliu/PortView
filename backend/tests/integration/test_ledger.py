import pytest

from app.models import Role
from factories import make_security, make_user, sign_in

BUY = "2026-02-02,BHP,BUY,10,20,2.50"
SELL = "2026-02-03,BHP,SELL,8,21,1"
ENTRY = {
    "trade_date": "2026-02-02",
    "ticker": " bhp ",
    "side": "buy",
    "quantity": "10",
    "price": "20",
    "fees": "2.50",
}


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


def reviewed(client, **updates):
    data = {**ENTRY, **updates}
    preview = client.post("/trades/preview", json=data)
    assert preview.status_code == 200, preview.text
    return {**data, "review": preview.json()["review"]}


def test_manual_trade_preview_agrees_with_cash_and_has_no_side_effects(operations):
    client = operations
    buy = {**ENTRY, "quantity": "2.5", "price": "1.002"}
    preview = client.post("/trades/preview", json=buy).json()
    assert preview["currency"] == "AUD"
    assert preview["gross"] == "2.51" and preview["cash_change"] == "-5.01"
    assert preview["saved_matches"] == 0
    assert (
        client.get("/trades").json()["total"] == client.get("/trades/events").json()["total"] == 0
    )
    assert client.post("/trades", json=buy).status_code == 422
    response = client.post("/trades", json={**buy, "review": preview["review"]})
    assert response.status_code == 201
    trade = response.json()
    assert trade["side"] == "BUY" and trade["ticker"] == "BHP"
    assert trade["revision"] == 1
    assert client.get("/cash").json()["items"][0]["amount"] == preview["cash_change"]
    sell = {**buy, "side": "SELL", "fees": "0.50"}
    preview = client.post("/trades/preview", json=sell).json()
    assert preview["cash_change"] == "2.01"
    assert client.post("/trades", json={**sell, "review": preview["review"]}).status_code == 201
    assert client.get("/cash").json()["items"][0]["amount"] == preview["cash_change"]
    assert client.get("/holdings").json() == []
    assert client.get("/trades/imports").json()["total"] == 0
    first = client.get("/trades/events").json()["items"][-1]
    assert first["action"] == "record_trade" and first["entity_id"] == trade["id"]
    assert first["actor"] == "Test operations" and first["after"]["quantity"] == "2.500000"


def test_manual_and_csv_duplicates_require_a_current_review(operations):
    client = operations
    data = reviewed(client)
    assert client.post("/trades", json={**data, "price": "21"}).status_code == 409
    assert upload(client, BUY).status_code == 201
    assert client.post("/trades", json={**data, "allow_match": True}).status_code == 409
    preview = client.post("/trades/preview", json=ENTRY).json()
    assert preview["saved_matches"] == 1
    data = {**ENTRY, "review": preview["review"]}
    assert client.post("/trades", json=data).json()["code"] == "matching_trade"
    confirmed = {**data, "allow_match": True}
    assert client.post("/trades", json=confirmed).status_code == 201
    assert client.post("/trades", json=confirmed).status_code == 409
    csv = upload(client, BUY.replace("10,", "10.0,"), preview=True).json()
    assert csv["rows"][0]["saved_matches"] == 2
    assert client.get("/holdings/BHP").json()["quantity"] == "20.000000"


def test_manual_entries_reject_invalid_fields_and_protect_later_sales(operations):
    client = operations
    for changes in (
        {"ticker": "ZZZ"},
        {"trade_date": "2999-02-01"},
        {"side": "SELL"},
        {"price": "0"},
        {"fees": "-1"},
        {"quantity": "1.0000001"},
    ):
        data = {**ENTRY, **changes}
        assert client.post("/trades/preview", json=data).status_code == 422
        assert client.post("/trades", json={**data, "review": "0" * 64}).status_code == 422
    assert upload(client, BUY, SELL).status_code == 201
    result = client.post("/trades/preview", json={**ENTRY, "side": "SELL", "quantity": "3"})
    assert result.status_code == 422 and "2026-02-03" in result.json()["detail"]
    assert client.get("/trades/events").json()["total"] == 1


def test_void_manual_trade_retains_audit_but_leaves_active_calculations(operations):
    client = operations
    trade = client.post("/trades", json=reviewed(client)).json()
    path = f"/trades/{trade['id']}"
    updated = client.post(path + "/correct", json=change(trade, price="22")).json()
    reason = {"reason": "Wrong account", "revision": 2}
    assert client.post(path + "/void", json={"revision": 2, "reason": " "}).status_code == 422
    assert client.post(path + "/void", json={**reason, "revision": 1}).status_code == 409
    assert client.post(path + "/void", json=reason).status_code == 204
    assert client.post(path + "/void", json=reason).status_code == 409
    assert client.post(path + "/correct", json=change(updated, price="30")).status_code == 409
    after_void = client.get("/trades").json()
    assert after_void["total"] == 0 and after_void["activity"] == []
    assert len(client.get("/trades/export").text.splitlines()) == 1
    assert client.get("/cash/balances").json() == []
    assert client.get("/holdings?include_closed=true").json() == []
    assert client.post("/income", json=PAYMENT).status_code == 422
    assert (
        client.post("/trades/preview", json={**ENTRY, "price": "22"}).json()["saved_matches"] == 0
    )
    events = client.get("/trades/events").json()["items"]
    assert [e["action"] for e in events] == ["void_trade", "correction", "record_trade"]
    assert events[0]["actor"] == "Test operations" and events[0]["reason"] == "Wrong account"
    assert events[0]["before"]["price"] == updated["price"]
    assert events[1]["before"] == events[2]["after"]


def test_void_protects_sales_and_income_and_invalidates_import_review(operations):
    client = operations
    assert upload(client, BUY, SELL).status_code == 201
    batch = client.get("/trades/imports").json()["items"][0]
    path = f"/trades/imports/{batch['id']}"
    buy, sale = client.get(path + "/trades").json()
    reason = {"reason": "Bad fill", "revision": 1}
    void_buy = f"/trades/{buy['id']}/void"
    assert client.post(void_buy, json=reason).status_code == 409
    assert client.post(f"/trades/{sale['id']}/void", json=reason).status_code == 204
    assert client.get("/holdings/BHP").json()["quantity"] == "10.000000"
    assert client.post(path + "/rollback", json=reason).status_code == 409
    payment = client.post("/income", json=PAYMENT).json()
    assert client.post(void_buy, json=reason).status_code == 409
    assert client.post(f"/income/{payment['id']}/void", json={"reason": "Error"}).status_code == 204
    assert client.post(path + "/rollback", json={**reason, "revision": 2}).status_code == 200
    assert client.post(void_buy, json=reason).status_code == 409
    rows = client.get(path + "/trades").json()
    assert rows[0]["voided_at"] is None and rows[1]["voided_at"]
    assert client.get("/trades/events").json()["items"][0]["before"]["trades"] == 1
    assert client.get("/trades").json()["total"] == 0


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
    activity = client.get("/trades?ticker=CBA").json()["activity"][0]
    assert activity["purchases"] == "240.00" and activity["fees"] == "3.00"
    assert client.post(correct, json=change(trade, price="40")).status_code == 409
    assert client.post(path + "/rollback", json=reason).status_code == 409
    assert client.get("/holdings").json()[0]["cost_basis"] == "243.00"
    save(*closes(find_by_ticker(db, "CBA"), {date(2026, 2, 3): "22"}))
    assert client.get("/portfolio/history").json()[0]["market_value"] == "264.00"
    reason["revision"] = 2
    assert client.post(path + "/rollback", json=reason).json()["rolled_back_at"]
    assert client.post(path + "/rollback", json=reason).status_code == 409
    assert client.post(correct, json=change(updated, price="40")).status_code == 409
    after_rollback = client.get("/trades").json()
    assert after_rollback["total"] == 0 and after_rollback["activity"] == []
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
    assert client.get("/income").status_code == 200
    assert client.post("/income", json=PAYMENT).status_code == 403
    assert client.post("/income/1/void", json={"reason": "Void"}).status_code == 403
    for path in (
        "/trades/preview",
        "/trades",
        "/trades/1/correct",
        "/trades/1/void",
        "/trades/imports/1/rollback",
    ):
        assert client.post(path, json={}).status_code == 403


PAYMENT = {"ticker": "BHP", "kind": "dividend", "paid_on": "2026-02-06", "amount": "12.50"}


def test_income_ledger_requires_a_session(db, client_with_session):
    client = client_with_session(db)
    assert client.get("/income").status_code == 401
    assert client.post("/income", json=PAYMENT).status_code == 401
    assert client.post("/income/1/void", json={"reason": "Duplicate"}).status_code == 401


def test_cash_income_counts_on_payment_date_even_after_a_sale(operations):
    client = operations
    upload(client, BUY, SELL.replace("8,21", "10,21"))
    assert client.post("/income", json=PAYMENT).status_code == 201
    assert client.post("/income", json=PAYMENT).status_code == 409
    assert (
        client.post(
            "/income", json={**PAYMENT, "kind": "distribution", "amount": "11.55"}
        ).status_code
        == 201
    )
    previous = client.get("/holdings?include_closed=true&as_of=2026-02-05").json()[0]
    current = client.get("/holdings/BHP").json()
    assert previous["cash_income"] == "0.00"
    assert current["cash_income"] == "24.05"
    assert current["realised_pnl"] == previous["realised_pnl"] == "6.50"
    assert current["quantity"] == "0.000000"
    assert client.get("/income?year=2025").json()["total"] == 0
    assert client.get("/income?ticker=CBA").json()["total"] == 0
    page = client.get("/income?year=2026&ticker=bhp&limit=1").json()
    assert len(page["items"]) == 1 and page["total"] == 2
    assert page["years"] == [2026]
    assert page["totals"] == [
        {"currency": "AUD", "dividends": "12.50", "distributions": "11.55", "total": "24.05"}
    ]


def test_void_income_before_removing_a_required_purchase(operations):
    client = operations
    upload(client, BUY)
    batch = client.get("/trades/imports").json()["items"][0]
    trade = client.get("/trades").json()["items"][0]
    payment = client.post("/income", json=PAYMENT).json()
    reason = {"reason": "Incorrect ticker"}
    rollback = f"/trades/imports/{batch['id']}/rollback"
    assert client.post(rollback, json={**reason, "revision": 1}).status_code == 409
    assert (
        client.post(f"/trades/{trade['id']}/correct", json=change(trade, ticker="CBA")).status_code
        == 409
    )
    path = f"/income/{payment['id']}/void"
    assert client.post(path, json={"reason": " "}).status_code == 422
    assert client.post(path, json=reason).status_code == 204
    assert client.post(path, json=reason).status_code == 409
    assert client.get("/income").json()["total"] == 0
    assert client.get("/holdings/BHP").json()["cash_income"] == "0.00"
    events = client.get("/trades/events").json()["items"]
    assert events[0]["action"] == "void_income"
    assert events[0]["reason"] == "Incorrect ticker"
    assert events[0]["before"] == events[1]["after"]
    assert client.post(rollback, json={**reason, "revision": 1}).status_code == 200


def test_payments_require_an_existing_purchase_and_valid_amount(operations):
    client = operations
    assert client.post("/income", json=PAYMENT).status_code == 422
    upload(client, BUY)
    for values in (
        {"ticker": "ZZZ"},
        {"paid_on": "2026-02-01"},
        {"paid_on": "2999-01-01"},
        {"amount": "0"},
        {"amount": "-1"},
        {"amount": "0.021"},
        {"kind": "sale"},
    ):
        assert client.post("/income", json={**PAYMENT, **values}).status_code == 422
    assert client.get("/income").json()["total"] == 0


def test_income_totals_never_mix_currencies(operations, save):
    other = make_security("ABC")
    other.currency = "USD"
    save(other)
    upload(operations, BUY, BUY.replace("BHP", "ABC"))
    for ticker in ("BHP", "ABC"):
        assert operations.post("/income", json={**PAYMENT, "ticker": ticker}).status_code == 201
    totals = operations.get("/income").json()["totals"]
    assert [(t["currency"], t["total"]) for t in totals] == [("AUD", "12.50"), ("USD", "12.50")]


def test_correcting_a_trade_to_match_another_requires_confirmation(operations):
    assert upload(operations, BUY, BUY.replace("10,20", "11,20")).status_code == 201
    trade = next(
        t for t in operations.get("/trades").json()["items"] if t["quantity"] == "11.000000"
    )
    path = f"/trades/{trade['id']}/correct"
    payload = change(trade, quantity="10")
    rejected = operations.post(path, json=payload)
    assert rejected.status_code == 409 and rejected.json()["code"] == "matching_trade"
    assert operations.post(path, json={**payload, "allow_match": True}).status_code == 200
    assert operations.get("/holdings/BHP").json()["quantity"] == "20.000000"


def test_split_changes_invalidate_import_reviews_and_protect_dependent_sales(operations):
    client = operations
    assert upload(client, BUY).status_code == 201
    trade = client.get("/trades").json()["items"][0]
    batch = client.get("/trades/imports").json()["items"][0]["id"]
    sale = SELL.replace(",8,", ",18,")
    old = upload(client, sale, preview=True).json()
    assert old["errors"]
    entry = reviewed(client, side="SELL", trade_date="2026-02-03", quantity="8")
    path = "/corporate-actions"
    data = {"ticker": "BHP", "effective_date": "2026-02-03", "new_units": 2, "old_units": 1}
    review = client.post(path + "/preview", json=data).json()["review"]
    split = client.post(path, json={**data, "review": review}).json()
    assert client.post("/trades", json=entry).status_code == 409
    reviewed(client, side="SELL", trade_date="2026-02-03", quantity="18")
    assert upload(client, sale, review=old["review"]).status_code == 409
    current = upload(client, sale, preview=True).json()
    assert not current["errors"]
    assert upload(client, sale, review=current["review"]).status_code == 201
    assert (
        client.post(f"{path}/{split['id']}/reverse", json={"reason": "Wrong split"}).status_code
        == 409
    )
    assert (
        client.post(f"/trades/{trade['id']}/correct", json=change(trade, quantity="8")).status_code
        == 409
    )
    assert (
        client.post(
            f"/trades/imports/{batch}/rollback", json={"revision": 1, "reason": "Wrong file"}
        ).status_code
        == 409
    )
    assert (
        client.post(f"/trades/{trade['id']}/correct", json=change(trade, quantity="9")).status_code
        == 200
    )
    assert client.get("/holdings").json() == []
