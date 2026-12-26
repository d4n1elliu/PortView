from datetime import date
from decimal import Decimal

import pytest

from app.models import Role
from app.services.price_provider import DailyClose
from app.services.prices import save_closes
from factories import buy, closes, make_security, make_user, sell, sign_in

PATH = "/corporate-actions"
DAY = date(2026, 3, 17)
PREVIOUS = date(2026, 3, 16)
SPLIT = {"ticker": "BHP", "effective_date": DAY.isoformat(), "new_units": 2, "old_units": 1}


@pytest.fixture
def stock(save):
    stock = make_security("BHP")
    save(stock, buy(stock, "100", "40"))
    return stock


@pytest.fixture
def operations(db, save, client_with_session, stock):
    save(make_user(Role.OPERATIONS))
    client = client_with_session(db)
    sign_in(client, Role.OPERATIONS)
    return client


def preview(client, **changes):
    return client.post(PATH + "/preview", json={**SPLIT, **changes})


def test_review_then_record_and_reverse_with_history(operations, save, stock):
    client = operations
    save(*closes(stock, {PREVIOUS: "50", DAY: "25"}))
    save(sell(stock, "10", "30", on=DAY))
    result = preview(client, ticker=" bhp ").json()
    assert Decimal(result["units_before"]) == 100
    assert Decimal(result["units_after"]) == 200
    assert result["average_cost_before"] == "40.000000"
    assert result["average_cost_after"] == "20.000000"
    assert result["cost_basis"] == "4000.00"
    assert result["legacy_prices"] == 1
    assert client.get(PATH).json()["total"] == 0
    assert client.get("/trades/events").json()["total"] == 0
    confirm = {**SPLIT, "review": result["review"]}
    assert client.post(PATH, json=SPLIT).status_code == 422
    assert client.post(PATH, json={**confirm, "new_units": 3}).status_code == 409
    created = client.post(PATH, json=confirm)
    assert created.status_code == 201, created.text
    split = created.json()
    assert client.post(PATH, json=confirm).status_code == 409
    assert preview(client, new_units=3).status_code == 409
    assert client.get(PATH + "?ticker=cba").json()["total"] == 0
    assert client.get(PATH + "?ticker=bhp").json()["items"] == [split]
    holding = client.get("/holdings/BHP").json()
    assert Decimal(holding["quantity"]) == 190
    assert holding["cost_basis"] == "3800.00"
    assert holding["realised_pnl"] == "100.00"
    earlier = client.get(f"/holdings?as_of={PREVIOUS}").json()[0]
    assert Decimal(earlier["quantity"]) == 100
    assert earlier["last_price"] == "50.000000"
    assert [p["market_value"] for p in client.get("/portfolio/history").json()] == [
        "5000.00",
        "4750.00",
    ]
    assert [Decimal(p["close"]) for p in client.get("/securities/BHP/prices").json()] == [25, 25]
    url = f"{PATH}/{split['id']}/reverse"
    assert client.post(url, json={"reason": " "}).status_code == 422
    reason = {"reason": "Wrong effective date"}
    assert client.post(url, json=reason).status_code == 204
    assert client.post(url, json=reason).status_code == 409
    assert Decimal(client.get("/holdings/BHP").json()["quantity"]) == 90
    cancelled = client.get(PATH).json()["items"][0]
    assert cancelled["reversed_by"] == cancelled["recorded_by"] == "Test operations"
    assert cancelled["reversal_reason"] == reason["reason"] and cancelled["reversed_at"]
    reversal, record = client.get("/trades/events").json()["items"]
    assert (reversal["action"], record["action"]) == ("reverse_split", "split")
    assert reversal["before"] == record["after"] == split
    assert reversal["reason"] == reason["reason"]
    assert (
        client.post(PATH, json={**confirm, "review": preview(client).json()["review"]}).status_code
        == 201
    )
    assert client.get(PATH + "?limit=1&offset=1").json()["items"] == [cancelled]


def test_adjusted_and_original_closes_survive_a_yahoo_refresh(operations, db, save, stock):
    client = operations
    first = date(2026, 3, 13)
    save(*closes(stock, {first: "60", PREVIOUS: "25", DAY: "25"}))
    cutoff = PREVIOUS.isoformat()
    review = preview(client, legacy_adjusted_from=cutoff).json()["review"]
    data = {**SPLIT, "legacy_adjusted_from": cutoff, "review": review}
    assert client.post(PATH, json=data).status_code == 201
    assert [Decimal(p["close"]) for p in client.get("/securities/BHP/prices").json()] == [
        30,
        25,
        25,
    ]
    save_closes(
        db,
        stock.id,
        [DailyClose(first, Decimal("30"), DAY), DailyClose(PREVIOUS, Decimal("25"), DAY)],
    )
    db.commit()
    assert [Decimal(p["close"]) for p in client.get("/securities/BHP/prices").json()] == [
        30,
        25,
        25,
    ]
    assert [p["market_value"] for p in client.get("/portfolio/history").json()] == ["5000.00"] * 2


def test_consolidation_keeps_fractional_units_and_cost_basis(operations, stock, save):
    save(*closes(stock, {PREVIOUS: "320"}))
    data = {**SPLIT, "new_units": 1, "old_units": 8, "legacy_adjusted_from": "all"}
    result = preview(operations, **data).json()
    assert operations.post(PATH, json={**data, "review": result["review"]}).status_code == 201
    holding = operations.get("/holdings/BHP").json()
    assert Decimal(holding["quantity"]) == Decimal("12.5")
    assert holding["cost_basis"] == holding["market_value"] == "4000.00"
    assert holding["average_cost"] == "320.000000"
    assert operations.get(f"/holdings?as_of={PREVIOUS}").json()[0]["last_price"] == "40.000000"


def test_changed_trades_invalidate_preview_and_short_sales_block_consolidation(
    operations, stock, save
):
    review = preview(operations).json()["review"]
    save(sell(stock, "51", "40", on=DAY))
    assert operations.post(PATH, json={**SPLIT, "review": review}).status_code == 409
    assert preview(operations, new_units=1, old_units=2).status_code == 409
    assert operations.get(PATH).json()["total"] == 0


@pytest.mark.parametrize(
    "changes",
    [
        {"new_units": 1},
        {"new_units": 0},
        {"new_units": 1.25},
        {"old_units": -1},
        {"new_units": True},
        {"old_units": 3},
        {"ticker": "UNKNOWN"},
        {"effective_date": "2999-01-01"},
        {"legacy_adjusted_from": DAY.isoformat()},
    ],
)
def test_invalid_splits_do_not_change_the_ledger(operations, changes):
    assert preview(operations, **changes).status_code == 422
    assert operations.get(PATH).json()["total"] == 0


@pytest.mark.parametrize("role", [Role.ANALYST, Role.PORTFOLIO_MANAGER])
def test_only_operations_can_change_splits(db, save, client_with_session, role):
    save(make_user(role))
    client = client_with_session(db)
    assert client.get(PATH).status_code == 401
    sign_in(client, role)
    assert client.get(PATH).status_code == 200
    assert preview(client).status_code == 403
    assert client.post(PATH, json={**SPLIT, "review": "a" * 64}).status_code == 403
    assert client.post(PATH + "/1/reverse", json={"reason": "Invalid"}).status_code == 403


def test_portfolio_and_benchmark_returns_are_neutral_on_the_split_date(operations, stock, save):
    benchmark = make_security("VAS")
    save(
        benchmark,
        *closes(benchmark, {PREVIOUS: "100", DAY: "25"}),
        *closes(stock, {PREVIOUS: "40", DAY: "20"}),
    )
    for ticker, ratio in (("BHP", 2), ("VAS", 4)):
        data = {**SPLIT, "ticker": ticker, "new_units": ratio}
        check = preview(operations, **data).json()
        if ticker == "VAS":
            assert Decimal(check["units_before"]) == 0
            assert check["average_cost_after"] is None
        assert operations.post(PATH, json={**data, "review": check["review"]}).status_code == 201
    performance = operations.get("/portfolio/performance").json()
    assert performance["benchmark"] == "VAS"
    assert [(Decimal(p["portfolio"]), Decimal(p["benchmark"])) for p in performance["growth"]] == [
        (1, 1),
        (1, 1),
    ]


def test_later_split_cannot_be_left_with_an_unrepresentable_fraction(operations):
    for new, old, day in ((3, 1, DAY.isoformat()), (1, 3, "2026-03-18")):
        data = {**SPLIT, "effective_date": day, "new_units": new, "old_units": old}
        review = preview(operations, **data).json()["review"]
        result = operations.post(PATH, json={**data, "review": review})
        assert result.status_code == 201
        if new == 3:
            first_id = result.json()["id"]
    response = operations.post(f"{PATH}/{first_id}/reverse", json={"reason": "Check ratio"})
    assert response.status_code == 422
    assert "six decimal" in response.json()["detail"]
    assert Decimal(operations.get("/holdings/BHP").json()["quantity"]) == 100
    assert operations.get("/trades/events").json()["total"] == 2
