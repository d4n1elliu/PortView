from datetime import date
from decimal import Decimal

from app.models import Role
from app.services.holdings import list_holdings
from app.services.prices import latest_prices
from app.services.trades import list_trades_oldest_first
from factories import buy, closes, make_security, make_user, sell, sign_in

MONDAY = date(2026, 11, 9)
TUESDAY = date(2026, 11, 10)
WEDNESDAY = date(2026, 11, 11)
NEXT_SUNDAY = date(2026, 11, 15)


def test_only_the_trades_made_by_the_date_are_listed(db, save):
    bhp = save(make_security("BHP"))
    save(buy(bhp, "1", "40", on=MONDAY), buy(bhp, "2", "40", on=TUESDAY))
    save(buy(bhp, "3", "40", on=WEDNESDAY))

    trades = list_trades_oldest_first(db, up_to=TUESDAY)

    assert [int(trade.quantity) for trade in trades] == [1, 2]


def test_the_price_is_the_latest_one_on_or_before_the_date(db, save):
    bhp, cba = save(make_security("BHP"), make_security("CBA"))
    save(*closes(bhp, {MONDAY: "40", TUESDAY: "41", WEDNESDAY: "42"}))
    save(*closes(cba, {WEDNESDAY: "150"}))

    on_tuesday = latest_prices(db, up_to=TUESDAY)
    on_sunday = latest_prices(db, up_to=NEXT_SUNDAY)

    assert on_tuesday["BHP"].close == Decimal("41")
    assert "CBA" not in on_tuesday
    assert on_sunday["BHP"].price_date == WEDNESDAY


def test_holdings_at_a_past_date_ignore_what_happened_later(db, save):
    bhp, cba = save(make_security("BHP"), make_security("CBA"))
    save(buy(bhp, "100", "40", on=MONDAY), sell(bhp, "100", "45", on=WEDNESDAY))
    save(buy(cba, "10", "150", on=WEDNESDAY))
    save(*closes(bhp, {MONDAY: "40", TUESDAY: "42", WEDNESDAY: "45"}))

    past = list_holdings(db, include_closed=False, as_of=TUESDAY)
    current = list_holdings(db, include_closed=False)

    assert [holding.security.ticker for holding in past] == ["BHP"]
    assert past[0].position.quantity == 100
    assert past[0].valuation.price_date == TUESDAY
    assert past[0].valuation.market_value == 4200
    assert [holding.security.ticker for holding in current] == ["CBA"]


def test_holdings_before_the_first_trade_are_empty(db, save):
    bhp = save(make_security("BHP"))
    save(buy(bhp, "100", "40", on=TUESDAY))

    assert list_holdings(db, include_closed=True, as_of=MONDAY) == []


def test_each_price_is_checked_against_the_requested_market_date(
    db, save, client_with_session, monkeypatch
):
    monkeypatch.setattr("app.services.holdings.market_today", lambda: NEXT_SUNDAY)
    monkeypatch.setattr("app.routes.holdings.market_today", lambda: NEXT_SUNDAY)
    bhp, cba, tls, vas = save(*(make_security(ticker) for ticker in ("BHP", "CBA", "TLS", "VAS")))
    save(*(buy(security, "1", "40", on=MONDAY) for security in (bhp, cba, tls, vas)))
    save(sell(vas, "1", "42", on=TUESDAY))
    save(*closes(bhp, {MONDAY: "40"}), *closes(cba, {WEDNESDAY: "42"}))
    save(make_user(Role.ANALYST))
    client = client_with_session(db)
    sign_in(client, Role.ANALYST)

    rows = client.get("/holdings?include_closed=true").json()
    assert {row["ticker"]: row["price_status"] for row in rows} == {
        "BHP": "stale",
        "CBA": "current",
        "TLS": "missing",
        "VAS": None,
    }
    assert client.get("/holdings/BHP").json()["price_status"] == "stale"
    assert rows[0]["market_value"] == "40.00"
    past = client.get(f"/holdings?as_of={TUESDAY}").json()
    assert {row["ticker"]: row["price_status"] for row in past} == {
        "BHP": "current",
        "CBA": "missing",
        "TLS": "missing",
    }
