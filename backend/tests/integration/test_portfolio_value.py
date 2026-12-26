from datetime import UTC, date, datetime
from decimal import Decimal

import pytest

from app.models import CashTransfer, ImportBatch, IncomePayment, Role, StockSplit
from app.services import portfolio_value
from factories import buy, closes, make_security, make_user, sell, sign_in

PATH = "/portfolio/value-history"
TODAY = date(2026, 3, 31)
FRIDAY, SATURDAY, SUNDAY, MONDAY = (date(2026, 3, day) for day in (13, 14, 15, 16))


@pytest.fixture
def client(db, save, client_with_session, monkeypatch):
    monkeypatch.setattr(portfolio_value, "market_today", lambda: TODAY)
    save(make_user())
    client = client_with_session(db)
    sign_in(client, Role.ANALYST)
    return client


def transfer(day, amount, currency="AUD", kind="deposit"):
    return CashTransfer(
        effective_date=day,
        amount=Decimal(amount),
        currency=currency,
        kind=kind,
        recorded_by_id=1,
        reference="Private reference",
    )


def read(client, **params):
    response = client.get(PATH, params=params)
    assert response.status_code == 200, response.text
    assert response.headers["cache-control"] == "no-store"
    assert "Private reference" not in response.text
    return response.json()


def test_reconciles_trades_fees_splits_income_and_transfers_with_each_statement(client, save):
    stock = make_security("ABC")
    save(
        stock,
        transfer(FRIDAY, "500"),
        buy(stock, "10", "10", "2", on=FRIDAY),
        *closes(stock, {FRIDAY: "12", MONDAY: "7"}),
        transfer(SATURDAY, "100"),
        StockSplit(
            security=stock, effective_date=SUNDAY, new_units=2, old_units=1, recorded_by_id=1
        ),
        sell(stock, "20", "7", "1", on=MONDAY),
        IncomePayment(
            security=stock,
            paid_on=TODAY,
            kind="distribution",
            amount=Decimal("5"),
            recorded_by_id=1,
        ),
        transfer(TODAY, "45", kind="withdrawal"),
    )
    data = read(client)
    assert data["currency"] == "AUD" and data["period"] == "inception"
    assert data["opening_value"] == "0.00"
    assert data["deposits"] == "600.00" and data["withdrawals"] == "45.00"
    assert data["investment_change"] == "42.00"
    points = data["points"]
    assert [p["date"] for p in points] == list(map(str, [FRIDAY, SATURDAY, SUNDAY, MONDAY, TODAY]))
    assert [p["total"] for p in points] == ["518.00", "618.00", "618.00", "637.00", "597.00"]
    assert points[1]["deposits"] == "100.00" and points[2]["holdings"] == "120.00"
    assert points[-1]["withdrawals"] == "45.00" and points[-1]["net_deposits"] == "555.00"
    for point in points:
        statement = client.get(
            "/portfolio/statement", params={"date_from": str(FRIDAY), "date_to": point["date"]}
        ).json()
        for key in ("holdings", "cash", "total"):
            assert point[key] == statement["closing"][key]


def test_period_carries_opening_value_and_lifetime_funding_across_month_end(client, save):
    stock = make_security("ABC")
    feb = date(2026, 2, 28)
    save(
        stock,
        transfer(feb, "100"),
        buy(stock, "1", "10", on=feb),
        *closes(stock, {feb: "12", MONDAY: "13"}),
        transfer(FRIDAY, "50"),
        transfer(FRIDAY, "20", kind="withdrawal"),
    )
    data = read(client, period="1m")
    assert data["opening_value"] == "102.00"
    assert data["deposits"] == "50.00" and data["withdrawals"] == "20.00"
    assert data["investment_change"] == "1.00"
    start, movement, priced, end = data["points"]
    assert start["date"] == "2026-03-01" and start["net_deposits"] == "100.00"
    assert movement["total"] == "132.00" and movement["stale"]
    assert priced["total"] == "133.00" and not priced["stale"]
    assert end["net_deposits"] == "130.00" and end["stale"]


def test_missing_close_leaves_a_gap_then_uses_rounded_position_values(client, save):
    a, b = make_security("AAA"), make_security("BBB")
    save(
        a,
        b,
        transfer(FRIDAY, "100"),
        buy(a, "1", "5", on=SATURDAY),
        buy(b, "1", "5", on=SATURDAY),
        *closes(a, {FRIDAY: "5.005"}),
        *closes(b, {MONDAY: "5.005"}),
    )
    first, gap, priced, end = read(client)["points"]
    assert first["total"] == "100.00" and first["holdings"] == "0.00"
    assert gap["cash"] == "90.00" and gap["holdings"] is None and gap["total"] is None
    assert priced["holdings"] == "10.02" and end["total"] == "100.02"


@pytest.mark.parametrize("oversell", [False, True])
def test_invalid_cash_hides_only_affected_dates_even_after_later_deposit(client, save, oversell):
    stock = make_security("ABC")
    trade = sell if oversell else buy
    save(
        stock,
        transfer(FRIDAY, "10"),
        trade(stock, "2", "10", on=SATURDAY),
        *closes(stock, {FRIDAY: "10"}),
        transfer(MONDAY, "100"),
    )
    data = read(client)
    assert data["cash_incomplete_from"] == str(SATURDAY)
    assert data["points"][0]["total"] == "10.00"
    assert data["investment_change"] is None
    for point in data["points"][1:]:
        assert point["total"] is None and point["cash"] is None
    assert data["points"][-1]["net_deposits"] == "110.00"


def test_cash_only_currency_excludes_other_positions_and_voided_or_future_entries(client, save):
    stock = make_security("ABC")
    cancelled = transfer(SATURDAY, "10", "USD")
    cancelled.voided_at = datetime.now(UTC)
    save(
        stock,
        buy(stock, "1", "10", on=FRIDAY),
        cancelled,
        transfer(MONDAY, "50", "USD"),
        transfer(date(2026, 4, 1), "70", "USD"),
    )
    data = read(client, currency="USD")
    assert data["cash_incomplete_from"] is None and data["investment_change"] == "0.00"
    assert [p["date"] for p in data["points"]] == [str(MONDAY), str(TODAY)]
    assert all(p["total"] == p["cash"] == "50.00" for p in data["points"])


def test_voided_trades_and_rollbacks_rebuild_the_series(client, db, save):
    stock = make_security("ABC")
    batch = ImportBatch(file_name="a.csv", file_hash="a" * 64, row_count=1, imported_by_id=1)
    imported = buy(stock, "1", "10", on=FRIDAY)
    imported.import_batch = batch
    manual = buy(stock, "1", "12", on=MONDAY)
    save(stock, batch, imported, manual, transfer(FRIDAY, "100"), *closes(stock, {FRIDAY: "12"}))
    assert read(client)["points"][-1]["total"] == "102.00"
    batch.rolled_back_at = manual.voided_at = datetime.now(UTC)
    db.flush()
    assert [p["total"] for p in read(client)["points"]] == ["100.00", "100.00"]


def test_empty_history_and_invalid_filters(client):
    assert read(client)["points"] == []
    for params in ({"currency": "aud"}, {"currency": "XYZ"}, {"period": "10d"}):
        assert client.get(PATH, params=params).status_code == 422


def test_missing_opening_price_withholds_period_change_even_if_current_value_is_known(client, save):
    stock = make_security("AAA")
    feb = date(2026, 2, 28)
    save(stock, transfer(feb, "200"), buy(stock, "2", "20", on=feb), *closes(stock, {FRIDAY: "21"}))
    data = read(client, period="1m")
    assert data["opening_value"] is None and data["investment_change"] is None
    assert data["points"][0]["total"] is None
    assert data["points"][-1]["total"] == "202.00"


def test_shortfall_before_selected_period_and_same_day_funding_correction(client, save):
    stock = make_security("AAA")
    dec = date(2025, 12, 31)
    save(stock, buy(stock, "1", "10", on=dec), transfer(FRIDAY, "40"), *closes(stock, {dec: "10"}))
    data = read(client, period="ytd")
    assert data["points"][0]["date"] == "2026-01-01"
    assert data["cash_incomplete_from"] == str(dec)
    assert data["opening_value"] is None and data["points"][-1]["cash"] is None
    save(transfer(dec, "10"))
    corrected = read(client, period="ytd")
    assert corrected["cash_incomplete_from"] is None
    assert corrected["opening_value"] == "10.00" and corrected["points"][-1]["total"] == "50.00"
    assert corrected["deposits"] == "40.00" and corrected["investment_change"] == "0.00"


def test_requires_authentication(db, client_with_session):
    assert client_with_session(db).get(PATH).status_code == 401
