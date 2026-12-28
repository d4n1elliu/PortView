from datetime import date, timedelta
from decimal import Decimal
from unittest.mock import patch

import pytest
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError, SQLAlchemyError

from app.domain.pricing import DailyClose
from app.models import CashTransfer, HealthAlertPreference, PortfolioAlert, Price, Role
from app.modules.health_alerts import service
from app.services import users
from app.services.price_refresh import refresh_prices
from factories import USER_PASSWORD, buy, closes, make_security, make_user, sell

HEALTH = "/portfolio/health"
PREFERENCES = HEALTH + "/preferences"
HISTORY = HEALTH + "/alerts"
START = date(2026, 3, 2)
DROP = START + timedelta(days=1)


def account(user_id=1):
    owner = make_user(Role.OPERATIONS, user_id=user_id)
    owner.email = f"member{user_id}@example.org"
    return owner


@pytest.fixture
def owner(save):
    return save(account())


@pytest.fixture
def client(owner, db, client_with_session):
    return client_with_session(db, owner)


def deposit(amount="1000", currency="AUD"):
    return CashTransfer(
        kind="deposit",
        effective_date=START,
        amount=Decimal(amount),
        currency=currency,
        reference="",
        recorded_by_id=1,
    )


def holding(save, quantity="10"):
    stock = make_security("BHP")
    save(stock, deposit(), buy(stock, quantity, "10", on=START), *closes(stock, {START: "10"}))
    return stock


def refresh(db, day, close):
    class Provider:
        def fetch_closes(self, ticker, start, end):
            return [DailyClose(day, Decimal(close))] if close else []

    result = refresh_prices(db, Provider(), day)
    assert not result.failed and not result.alerts_failed
    return result


def history(client, **params):
    response = client.get(HISTORY, params=params)
    assert response.status_code == 200 and response.headers["cache-control"] == "no-store"
    return response.json()


def by_key(client):
    return {
        (row["details"]["kind"], row["details"].get("ticker")): row
        for row in history(client, status="active")["items"]
    }


def test_settings_and_history_require_authentication(db, client_with_session):
    client = client_with_session(db)
    for path in (PREFERENCES, HISTORY, HEALTH):
        assert client.get(path).status_code == 401
    assert client.patch(PREFERENCES, json={"drawdown_limit_pct": 8}).status_code == 401


@pytest.mark.parametrize(
    "change",
    [
        {},
        {"user_id": 3},
        {"email": "someone@example.org"},
        {"drawdown_limit_pct": None},
        {"drawdown_limit_pct": True},
        {"drawdown_limit_pct": "0"},
        {"drawdown_limit_pct": "100.01"},
        {"drawdown_limit_pct": "5.001"},
        {"drawdown_limit_pct": "NaN"},
        {"email_kinds": None},
        {"email_kinds": ["unrecognised"]},
        {"email_kinds": ["drift", "drift"]},
    ],
)
def test_invalid_changes_are_rejected_without_overwriting_preferences(client, change):
    assert client.patch(PREFERENCES, json={"drawdown_limit_pct": "0.01"}).status_code == 200
    assert client.patch(PREFERENCES, json=change).status_code == 422
    assert client.get(PREFERENCES).json()["drawdown_limit_pct"] == "0.01"
    assert client.patch(PREFERENCES, json={"drawdown_limit_pct": "100"}).status_code == 200


def test_each_account_has_one_limit_across_sessions_and_private_history(
    owner, save, db, client_with_session
):
    second = save(account(2))
    holding(save)

    def login(user):
        client = client_with_session(db)
        response = client.post("/auth/login", json={"email": user.email, "password": USER_PASSWORD})
        assert response.status_code == 200
        return client

    first = login(owner)
    other = login(second)
    assert first.get(PREFERENCES).headers["cache-control"] == "no-store"
    assert first.get(PREFERENCES).json() == {
        "can_manage": True,
        "drawdown_limit_pct": "10.00",
        "email_available": False,
        "email_kinds": [],
    }
    assert history(first)["checked_on"] is None
    assert first.patch(PREFERENCES, json={"drawdown_limit_pct": "10.01"}).status_code == 200
    assert login(owner).get(HEALTH).json()["preferences"]["drawdown_limit_pct"] == "10.01"
    assert other.get(HEALTH).json()["preferences"]["drawdown_limit_pct"] == "10.00"
    assert first.patch(PREFERENCES, json={"email_kinds": ["drawdown"]}).status_code == 403
    with patch.object(service, "portfolio_health", wraps=service.portfolio_health) as compute:
        refresh(db, DROP, "9")
        compute.assert_called_once()
    assert history(first, user_id=second.id)["total"] == 0
    page = history(other)
    assert page["active"] == page["total"] == 1
    (event,) = page["items"]
    assert event["email_status"] == "off"
    assert event["details"]["kind"] == "drawdown"
    assert Decimal(event["details"]["decline_pct"]) == 10
    assert event["details"]["peak_date"] == str(START)
    assert "user_id" not in event and "batch_id" not in event
    assert owner.email not in str(page) and second.email not in str(page)
    assert other.get(HISTORY, params={"status": "invalid"}).status_code == 422
    assert other.get(HISTORY, params={"limit": 0}).status_code == 422


@pytest.mark.parametrize("reason", ["demo", "locked"])
def test_shared_accounts_have_live_checks_without_personal_history(
    db, save, client_with_session, monkeypatch, reason
):
    shared = save(make_user() if reason == "demo" else account())
    if reason == "locked":
        monkeypatch.setattr(users, "PASSWORD_LOCKED_EMAILS", [shared.email])
    save(make_user(Role.OPERATIONS, user_id=2, is_active=False))
    client = client_with_session(db, shared)
    holding(save)
    refresh(db, DROP, "9")
    assert client.get(HEALTH).json()["has_activity"]
    assert not client.get(PREFERENCES).json()["can_manage"]
    assert client.patch(PREFERENCES, json={"drawdown_limit_pct": 15}).status_code == 403
    assert not history(client)["available"]
    assert not db.scalar(select(HealthAlertPreference))


def test_persistent_recovered_and_recurring_drawdowns_have_separate_history(client, save, db):
    stock = holding(save)
    save(*closes(stock, {DROP + timedelta(days=4): "11"}))
    refresh(db, DROP, "9")
    (first,) = history(client)["items"]
    refresh(db, DROP, "8")
    (repeated,) = history(client)["items"]
    assert repeated["id"] == first["id"]
    assert Decimal(repeated["details"]["decline_pct"]) == 20
    refresh(db, DROP + timedelta(days=1), "10")
    assert history(client, status="active")["total"] == 0
    (resolved,) = history(client, status="resolved")["items"]
    assert resolved["opened_on"] == resolved["last_seen_on"] == str(DROP)
    assert resolved["resolved_on"] == str(DROP + timedelta(days=1))
    refresh(db, DROP + timedelta(days=2), "9")
    latest = history(client, limit=1)
    assert (latest["total"], latest["active"]) == (2, 1)
    assert latest["items"][0]["id"] != resolved["id"]
    assert history(client, limit=1, offset=1)["items"] == [resolved]
    service.record_health_alerts(db, DROP)
    db.commit()
    assert history(client, limit=1) == latest


def test_missing_prices_keep_unavailable_checks_open_until_confirmed(client, save, db):
    holding(save, "60")
    plan = {
        "currency": "AUD",
        "revision": 0,
        "drift_limit_pp": "5",
        "concentration_limit_pct": "55",
        "targets": [{"ticker": "BHP", "percent": "75"}],
    }
    assert client.post("/allocation", json=plan).status_code == 201
    refresh(db, DROP, "9")
    first = by_key(client)
    assert set(first) == {
        ("drawdown", None),
        ("concentration", "BHP"),
        ("drift", None),
        ("drift", "BHP"),
    }
    gap = DROP + timedelta(days=8)
    assert refresh(db, gap, None).stale == ["BHP"]
    paused = by_key(client)
    for key, initial in first.items():
        assert paused[key]["awaiting_data"]
        assert paused[key]["id"] == initial["id"]
        assert paused[key]["last_seen_on"] == str(DROP)
    assert not paused["stale_price", "BHP"]["awaiting_data"]
    assert not history(client, status="resolved")["items"]
    refresh(db, gap, "9")
    current = by_key(client)
    assert set(current) == set(first)
    for key, row in current.items():
        assert not row["awaiting_data"]
        assert row["last_seen_on"] == str(gap) and row["id"] == first[key]["id"]
    assert history(client, status="resolved")["total"] == 1


def test_cash_shortfalls_oversales_and_missing_prices_are_tracked_per_currency(client, save, db):
    a, b = make_security("BHP"), make_security("XYZ")
    b.currency = "USD"
    save(
        a, b, buy(a, "3", "10", on=START), buy(b, "3", "15", on=START), sell(a, "4", "10", on=DROP)
    )
    refresh(db, DROP, None)
    rows = history(client)["items"]
    assert {(row["details"]["kind"], row["details"]["currency"]) for row in rows} == {
        ("cash_shortfall", "AUD"),
        ("cash_shortfall", "USD"),
        ("oversold", "AUD"),
        ("missing_price", "USD"),
    }
    save(deposit(currency="USD"))
    refresh(db, DROP, None)
    (resolved,) = history(client, status="resolved")["items"]
    assert (
        resolved["details"]["currency"] == "USD" and resolved["details"]["kind"] == "cash_shortfall"
    )


def test_issue_kind_filters_counts_and_pages_before_status(client, save, db):
    a, b = make_security("BHP"), make_security("XYZ")
    b.currency = "USD"
    save(a, b, buy(a, "3", "10", on=START), buy(b, "3", "15", on=START))
    refresh(db, DROP, None)
    save(deposit(currency="USD"))
    refresh(db, DROP, None)
    page = history(client, kind="cash_shortfall", offset=1, limit=1)
    assert (page["total"], page["active"]) == (2, 1)
    assert [item["details"]["kind"] for item in page["items"]] == ["cash_shortfall"]
    resolved = history(client, kind="cash_shortfall", status="resolved")
    assert (resolved["total"], resolved["active"]) == (1, 1)
    assert resolved["items"][0]["details"]["currency"] == "USD"
    assert history(client, kind="drawdown")["active"] == 0
    assert client.get(HISTORY, params={"kind": "invalid"}).status_code == 422


def test_database_rejects_duplicate_active_breaches(client, save, owner, db):
    holding(save)
    refresh(db, DROP, "9")
    with pytest.raises(IntegrityError), db.begin_nested():
        save(
            PortfolioAlert(
                user_id=owner.id,
                alert_key="drawdown",
                details={},
                opened_on=DROP,
                last_seen_on=DROP,
            )
        )
    assert history(client)["active"] == 1


def test_health_failure_does_not_rollback_prices_or_watchlist_checks(client, save, db, app_events):
    stock = holding(save)
    with patch(
        "app.services.price_refresh.record_health_alerts", side_effect=SQLAlchemyError("private")
    ):

        class Provider:
            def fetch_closes(self, ticker, start, end):
                return [DailyClose(DROP, Decimal("9"))]

        result = refresh_prices(db, Provider(), DROP)
    assert result.alerts_failed and result.needs_attention
    (failure,) = app_events("health_alerts_failed")
    assert failure["job"] == "price_refresh" and "private" not in str(failure)
    assert (
        db.scalar(
            select(Price.close).where(Price.security_id == stock.id, Price.price_date == DROP)
        )
        == 9
    )
    assert db.scalar(select(func.count()).select_from(PortfolioAlert)) == 0
    refresh(db, DROP, None)
    assert history(client)["active"] == 1
