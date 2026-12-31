from datetime import date, timedelta
from decimal import Decimal

import pytest
from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app.models import PortfolioAlert, PriceAlert, Role, StockSplit, Trade, WatchlistEntry
from app.modules.health_alerts.service import record_health_alerts
from app.modules.watchlist.alerts import record_price_alerts
from app.portfolio_scope import current_owner, portfolio_for
from app.services.market_time import market_today
from factories import buy, closes, make_security, make_user
from scripts.verify_release import database_checks

CSV = "trade_date,ticker,side,quantity,price,fees\n2026-02-02,BHP,BUY,10,20,1"
DEPOSIT = {
    "kind": "deposit",
    "currency": "AUD",
    "effective_date": "2026-02-02",
    "amount": "1000.00",
}
PAYMENT = {"kind": "dividend", "ticker": "BHP", "paid_on": "2026-02-03", "amount": "3.50"}
SPLIT = {"ticker": "BHP", "effective_date": "2026-02-04", "new_units": 2, "old_units": 1}


@pytest.fixture
def members(save):
    team = make_user(Role.OPERATIONS)
    team.email = "team@example.org"
    alice, bob = make_user(Role.PERSONAL, 2), make_user(Role.PERSONAL, 3)
    alice.email, bob.email = "alice@example.org", "bob@example.org"
    alice.name, bob.name = "Alice", "Bob"
    return save(team, alice, bob)


def test_release_check_finds_forced_policies_in_a_read_only_transaction(migrated_engine):
    with Session(migrated_engine) as session:
        checks = database_checks(session)
        assert session.scalar(text("SHOW transaction_read_only")) == "on"
    assert dict(checks)["Database revision matches this backend"]
    # CI's PostgreSQL service uses a superuser. Check the policies independently of the role.
    assert any(label.startswith("Forced row security") and passed for label, passed in checks)


def test_identical_portfolios_have_separate_imports_balances_events_and_targets(
    db, save, members, client_with_session
):
    stock = make_security("BHP")
    save(stock, *closes(stock, {market_today(): "10"}))
    ids = []
    for member in members:
        client = client_with_session(db, member)
        for endpoint in (
            "/trades",
            "/trades/events",
            "/trades/imports",
            "/cash",
            "/income",
            "/corporate-actions",
        ):
            page = client.get(endpoint)
            assert page.status_code == 200, page.text
            assert page.json()["total"] == 0, (endpoint, page.text)
        assert client.get("/cash/balances").json() == []
        assert client.get("/portfolio/health").json()["has_activity"] is False
        transfer = client.post("/cash", json=DEPOSIT)
        assert transfer.status_code == 201, transfer.text
        files = {"file": (member.name + ".csv", CSV, "text/csv")}
        result = client.post("/trades/import", files=files)
        assert result.status_code == 201, result.text
        assert client.post("/trades/import", files=files).status_code == 409
        payment = client.post("/income", json=PAYMENT)
        assert payment.status_code == 201, payment.text
        preview = client.post("/corporate-actions/preview", json=SPLIT).json()
        split = client.post("/corporate-actions", json={**SPLIT, "review": preview["review"]})
        assert split.status_code == 201, split.text
        targets = {
            "currency": "AUD",
            "revision": 0,
            "drift_limit_pp": "5",
            "concentration_limit_pct": "25",
            "targets": [{"ticker": "BHP", "percent": str(member.id * 10)}],
        }
        plan = client.post("/allocation", json=targets)
        assert plan.status_code == 201, plan.text
        trade = client.get("/trades").json()["items"][0]
        batch = client.get("/trades/imports").json()["items"][0]
        ids.append(
            (
                trade["id"],
                batch["id"],
                transfer.json()["id"],
                payment.json()["id"],
                split.json()["id"],
            )
        )
        assert client.get("/cash/balances").json()[0]["balance"] == "802.50"

    for index, member in enumerate(members):
        client = client_with_session(db, member)
        assert client.get("/trades").json()["total"] == 1
        assert client.get("/trades/events").json()["total"] == 5
        assert client.get("/allocation").json()["saved_by"] == member.name
        assert member.name + ".csv" in client.get("/trades/imports").text
        trade, batch, transfer, payment, split = ids[index - 1]
        change = {"revision": 1, "reason": "Wrong transaction"}
        for path in (f"/trades/{trade}/void", f"/trades/imports/{batch}/rollback"):
            assert client.post(path, json=change).status_code == 404
        for path in (
            f"/cash/{transfer}/void",
            f"/income/{payment}/void",
            f"/corporate-actions/{split}/reverse",
        ):
            response = client.post(path, json={"reason": "Incorrect entry"})
            assert response.status_code == 404, (path, response.text)
        assert client.get("/cash/balances").json()[0]["balance"] == "802.50"


def test_alert_jobs_assess_the_correct_ledger_and_restore_the_original_scope(db, save, members):
    team, alice, bob = members
    first, second = save(make_security("BHP"), make_security("CBA"))
    save(buy(first, "10", "20", on=date(2026, 2, 2)))
    with portfolio_for(db, alice):
        save(buy(second, "5", "10", on=date(2026, 2, 2)))
        db.commit()
        assert db.scalars(select(Trade.security_id)).all() == [second.id]
        assert db.scalar(text("SELECT current_setting('portview.portfolio_owner_id')")) == str(
            alice.id
        )
    assert current_owner(db) is None
    assert db.scalar(text("SELECT current_setting('portview.portfolio_owner_id')")) == ""
    record_health_alerts(db, market_today())
    db.flush()
    assert db.scalars(select(Trade.security_id)).all() == [first.id]
    tickers = {
        (alert.user_id, alert.details.get("ticker")) for alert in db.scalars(select(PortfolioAlert))
    }
    assert (team.id, "BHP") in tickers and (alice.id, "CBA") in tickers
    assert (team.id, "CBA") not in tickers and (alice.id, "BHP") not in tickers
    assert not any(user_id == bob.id for user_id, _ in tickers)


def test_archiving_protects_private_holdings_and_targets_without_exposing_them(
    db, save, members, client_with_session
):
    team, alice, bob = members
    held, _, _ = save(make_security("BHP"), make_security("CBA"), make_security("XYZ"))
    with portfolio_for(db, alice):
        save(buy(held, "5", "20", on=market_today()))
    client = client_with_session(db, alice)
    assert len(client.get("/securities/BHP/history").json()["events"]) == 1
    client = client_with_session(db, bob)
    assert client.get("/securities/BHP/history").json()["events"] == []
    assert (
        client.post(
            "/allocation",
            json={
                "currency": "AUD",
                "revision": 0,
                "drift_limit_pp": "5",
                "concentration_limit_pct": "25",
                "targets": [{"ticker": "CBA", "percent": "10"}],
            },
        ).status_code
        == 201
    )

    client = client_with_session(db, team)
    change = {"revision": 1, "reason": "Retire unused security"}
    for ticker in ("BHP", "CBA"):
        result = client.post(f"/securities/{ticker}/archive", json=change)
        assert result.status_code == 409 and "linked records" in result.text
        assert current_owner(db) is None
    assert client.post("/securities/XYZ/archive", json=change).status_code == 200
    assert client.get("/securities/BHP/history").json()["events"] == []


def test_watchlist_checks_use_each_owners_stock_splits(db, save, members):
    _, alice, _ = members
    day = date(2026, 3, 17)
    stock = save(make_security("BHP"))
    save(*closes(stock, {day: "20"}))
    with portfolio_for(db, alice):
        split = save(
            StockSplit(
                security=stock,
                recorded_by_id=alice.id,
                new_units=2,
                old_units=1,
                effective_date=day,
            )
        )
    for user in members:
        save(
            WatchlistEntry(
                user_id=user.id,
                security_id=stock.id,
                direction="at_or_above",
                target_price=Decimal("10"),
                split_ids=[split.id] if user == alice else [],
                was_reached=False,
                checked_through=day - timedelta(days=1),
            )
        )
    record_price_alerts(db, day, {})
    db.flush()
    assert set(db.scalars(select(PriceAlert.user_id))) == {user.id for user in members}
    assert current_owner(db) is None
