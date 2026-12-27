from datetime import UTC, date, datetime
from decimal import Decimal

import pytest

from app.models import ImportBatch, IncomePayment, Role, StockSplit
from factories import buy, closes, make_security, make_user, sell, sign_in

PATH = "/income/analytics"
OPENED = date(2022, 1, 1)
TODAY = date(2024, 2, 29)


@pytest.fixture(autouse=True)
def market_date(monkeypatch):
    monkeypatch.setattr("app.modules.income.analytics.market_today", lambda: TODAY)


@pytest.fixture
def client(db, save, client_with_session):
    save(make_user(Role.ANALYST))
    client = client_with_session(db)
    sign_in(client, Role.ANALYST)
    return client


def receipt(stock, day, amount, kind="dividend"):
    return IncomePayment(
        security=stock,
        paid_on=date.fromisoformat(day),
        amount=Decimal(amount),
        kind=kind,
        recorded_by_id=1,
    )


def report(client, **params):
    response = client.get(PATH, params=params)
    assert response.status_code == 200, response.text
    return response.json()


def test_read_access_year_validation_and_empty_history(db, client_with_session, save):
    save(make_user())
    client = client_with_session(db)
    assert client.get(PATH).status_code == 401
    sign_in(client, Role.ANALYST)
    for params in ({"year": 1}, {"year": 2025}, {"ticker": "X" * 13}):
        assert client.get(PATH, params=params).status_code == 422
    assert report(client) == {
        "years": [2024],
        "as_of": "2024-02-29",
        "previous_as_of": "2023-02-28",
        "currencies": [],
    }


def test_elapsed_months_and_trailing_income_have_different_cutoffs(client, save):
    stock = make_security("AAA")
    void = receipt(stock, "2024-01-09", "600")
    void.voided_at = datetime.now(UTC)
    save(
        stock,
        buy(stock, "10", "19.50", "5", on=OPENED),
        StockSplit(
            security=stock,
            effective_date=date(2023, 9, 1),
            new_units=2,
            old_units=1,
            recorded_by_id=1,
        ),
        receipt(stock, "2023-02-28", "4"),
        receipt(stock, "2023-03-01", "3"),
        receipt(stock, "2024-02-20", "2.50", "distribution"),
        receipt(stock, "2024-02-29", "3.50"),
        receipt(stock, "2024-03-01", "90"),
        void,
    )
    result = report(client)
    assert result["years"] == [2024, 2023]
    (aud,) = result["currencies"]
    assert aud["months"] == [
        {
            "month": 1,
            "dividends": "0.00",
            "distributions": "0.00",
            "total": "0.00",
            "previous_total": "0.00",
        },
        {
            "month": 2,
            "dividends": "3.50",
            "distributions": "2.50",
            "total": "6.00",
            "previous_total": "4.00",
        },
    ]
    assert aud["change"] == "2.00" and aud["change_fraction"] == "0.500000"
    assert aud["holdings"] == [
        {
            "ticker": "AAA",
            "sector": "Materials",
            "share": "1.000000",
            "total": "6.00",
            "trailing_income": "9.00",
            "yield_on_cost": "0.045000",
            "yield_status": "available",
        }
    ]


def test_income_views_share_the_payment_cutoff_and_ignore_voids(client, save, monkeypatch):
    monkeypatch.setattr("app.services.total_return.market_today", lambda: TODAY)
    stock = make_security("AAA")
    void = receipt(stock, "2024-02-28", "100")
    void.voided_at = datetime.now(UTC)
    save(
        stock,
        buy(stock, "10", "20", on=OPENED),
        *closes(stock, {OPENED: "20", TODAY: "20"}),
        void,
        receipt(stock, "2024-02-28", "2.50"),
        receipt(stock, "2024-02-29", "3.50", "distribution"),
        receipt(stock, "2024-03-01", "50"),
    )

    (holding,) = client.get(f"/holdings?as_of={TODAY}").json()
    (cash,) = client.get(f"/cash?as_of={TODAY}").json()["balances"]
    (income,) = report(client)["currencies"]
    performance = client.get("/portfolio/performance?basis=total").json()
    assert holding["cash_income"] == cash["income"] == income["total"] == "6.00"
    assert performance["attribution"]["inception"]["cash_income"] == "6.00"
    assert performance["pending_income"] == "0.00"


def test_filtered_payment_pages_keep_totals_and_stable_same_day_order(client, save):
    a, b = make_security("AAA"), make_security("BBB")
    first = receipt(a, "2023-12-31", "4")
    second = receipt(a, "2023-12-31", "6", "distribution")
    void = receipt(a, "2022-01-01", "20")
    void.voided_at = datetime.now(UTC)
    save(a, b, first, second, void, receipt(b, "2023-06-01", "9"), receipt(a, "2024-01-01", "1"))

    for offset, payment in enumerate((second, first)):
        params = {"ticker": " aAa ", "year": 2023, "limit": 1, "offset": offset}
        page = client.get("/income", params=params).json()
        assert [item["id"] for item in page["items"]] == [payment.id]
        assert page["total"] == 2
        assert page["years"] == [2024, 2023]
        assert page["totals"] == [
            {"currency": "AUD", "dividends": "4.00", "distributions": "6.00", "total": "10.00"}
        ]


def test_full_year_matches_ledger_across_pages_and_currencies(client, save):
    a, b, c, d = (
        make_security("AAA"),
        make_security("BBB"),
        make_security("CCC", "Banks"),
        make_security("DDD"),
    )
    d.currency = "USD"
    for stock in (a, b, c, d):
        save(stock, buy(stock, "1", "100", on=OPENED))
    save(
        *(receipt(a, f"2023-01-{day:02}", "0.50") for day in range(1, 31)),
        receipt(b, "2023-09-01", "5", "distribution"),
        receipt(c, "2023-12-31", "10"),
        receipt(d, "2023-08-01", "75"),
        sell(a, "1", "120", on=TODAY),
    )
    result = report(client, year=2023)
    assert result["as_of"] == "2023-12-31" and result["previous_as_of"] == "2022-12-31"
    aud, usd = result["currencies"]
    assert len(aud["months"]) == 12
    assert aud["change_fraction"] is None and aud["change"] == "30.00"
    assert usd["total"] == "75.00" and usd["currency"] == "USD"
    ledger = client.get("/income?year=2023&limit=1").json()
    for summary, comparison in zip(ledger["totals"], result["currencies"], strict=True):
        assert comparison["currency"] == summary["currency"]
        for field in ("dividends", "distributions", "total"):
            assert Decimal(comparison[field]) == Decimal(summary[field])
    assert [h["ticker"] for h in aud["holdings"]] == ["AAA", "CCC", "BBB"]
    assert aud["holdings"][0]["yield_on_cost"] == "0.150000"
    assert aud["sectors"] == [
        {"sector": "Materials", "total": "20.00", "share": "0.666667"},
        {"sector": "Banks", "total": "10.00", "share": "0.333333"},
    ]
    (filtered,) = report(client, year=2023, ticker=" bBb ")["currencies"]
    assert filtered["total"] == "5.00" and filtered["holdings"][0]["share"] == "1.000000"
    assert report(client, ticker="DDD")["currencies"] == []


def test_prior_only_currency_has_a_decline_without_a_bogus_breakdown(client, save):
    stock = make_security("AAA")
    save(stock, buy(stock, "2", "20", on=OPENED), receipt(stock, "2023-01-01", "8"))
    (aud,) = report(client)["currencies"]
    assert aud["total"] == "0.00" and aud["previous_total"] == "8.00"
    assert aud["change"] == "-8.00" and aud["change_fraction"] == "-1.000000"
    assert aud["holdings"] == aud["sectors"] == []


def test_changed_or_incomplete_positions_keep_income_without_yield(client, save):
    a, b, c, d = [make_security(ticker) for ticker in ("AAA", "BBB", "CCC", "DDD")]
    for stock in (a, b, c, d):
        save(stock, buy(stock, "2", "100", on=OPENED), receipt(stock, "2024-02-15", "5"))
    day = date(2023, 3, 1)
    save(
        sell(a, "2", "100", on=day),
        sell(b, "1", "100", on=day),
        sell(c, "3", "100", on=day),
        sell(d, "2", "100", on=day),
        buy(d, "2", "100", on=TODAY),
    )
    (aud,) = report(client)["currencies"]
    assert aud["total"] == "20.00"
    assert [row["yield_status"] for row in aud["holdings"]] == [
        "closed",
        "traded",
        "incomplete",
        "traded",
    ]
    assert all(row["yield_on_cost"] is None for row in aud["holdings"])


def test_discarded_trades_do_not_suppress_or_change_yield(client, save):
    stock = make_security("AAA")
    now = datetime.now(UTC)
    batch = ImportBatch(
        file_hash="a" * 64, file_name="test.csv", row_count=1, imported_by_id=1, rolled_back_at=now
    )
    rolled_back = sell(stock, "1", "10", on=TODAY)
    rolled_back.import_batch = batch
    void = buy(stock, "5", "10", on=TODAY)
    void.voided_at = now
    save(
        stock,
        buy(stock, "2", "50", on=OPENED),
        rolled_back,
        void,
        receipt(stock, "2024-02-01", "5"),
    )
    (aud,) = report(client)["currencies"]
    assert aud["holdings"][0]["yield_on_cost"] == "0.050000"
