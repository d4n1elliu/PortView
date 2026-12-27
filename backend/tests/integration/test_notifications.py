from datetime import UTC, datetime, timedelta
from decimal import Decimal

import pytest
from sqlalchemy import select, update

from app.models import (
    ActivityKind,
    AuthMethod,
    DeliveryStatus,
    HealthAlertPreference,
    PortfolioAlert,
    PriceAlert,
    ReportDelivery,
    SecurityEvent,
)
from app.modules.security_activity.service import RETENTION
from app.services import users
from factories import make_security, make_user

URL = "/notifications"
NOW = datetime.now(UTC) - timedelta(seconds=30)
DAY = NOW.date()


@pytest.fixture
def owner(save):
    user = make_user()
    user.email = "notifications@example.org"
    return save(user)


@pytest.fixture
def client(db, client_with_session, owner):
    return client_with_session(db, owner)


def security(owner, kind=ActivityKind.PASSWORD_CHANGED, **values):
    return SecurityEvent(
        user_id=owner.id,
        kind=kind,
        client_label="Firefox on Linux",
        created_at=values.pop("created_at", NOW),
        **values,
    )


def price(owner, stock, **values):
    return PriceAlert(
        user_id=owner.id,
        security_id=stock.id,
        price_date=DAY,
        currency="AUD",
        direction="at_or_above",
        target_price=Decimal("2.500000"),
        close=Decimal("3.000001"),
        **values,
    )


def report(owner, frequency="weekly", **values):
    return ReportDelivery(
        user_id=owner.id,
        date_from=DAY - timedelta(days=6),
        date_to=DAY,
        frequency=frequency,
        status=values.pop("status", DeliveryStatus.SENT),
        attempts=1,
        updated_at=NOW - timedelta(minutes=1),
        **values,
    )


@pytest.fixture
def events(owner, save):
    stock = save(make_security("BHP"))
    save(HealthAlertPreference(user_id=owner.id, email_kinds=["drawdown"]))
    return save(
        security(
            owner,
            ActivityKind.SIGNED_IN,
            method=AuthMethod.PASSKEY,
            new_browser=True,
            browser_digest=b"private",
        ),
        report(owner),
        price(owner, stock, created_at=NOW - timedelta(minutes=2)),
        PortfolioAlert(
            user_id=owner.id,
            created_at=NOW - timedelta(minutes=3),
            alert_key="drawdown",
            details={
                "kind": "drawdown",
                "as_of": str(DAY),
                "peak_date": str(DAY - timedelta(days=2)),
                "decline_pct": "12.75",
                "limit_pct": "10.00",
            },
            opened_on=DAY,
            last_seen_on=DAY,
        ),
    )


def inbox(client, **params):
    response = client.get(URL, params=params)
    assert response.status_code == 200
    assert response.headers["cache-control"] == "no-store"
    return response.json()


def count(client):
    response = client.get(URL + "/unread")
    assert response.status_code == 200
    assert response.headers["cache-control"] == "no-store"
    return response.json()["unread"]


def change(client, item, is_read=True):
    response = client.patch(URL + "/" + item["id"], json={"is_read": is_read})
    assert response.status_code == 204 and not response.content


def test_notifications_require_a_session(db, client_with_session):
    client = client_with_session(db)
    assert client.get(URL).status_code == 401
    assert client.get(URL + "/unread").status_code == 401
    assert client.patch(URL + "/health:1", json={"is_read": True}).status_code == 401
    assert client.post(URL + "/read-all", json={"through": NOW.isoformat()}).status_code == 401


def test_combines_current_sources_in_chronological_order(client, events):
    page = inbox(client)
    assert page["total"] == page["unread"] == count(client) == 4
    rows = page["items"]
    assert [r["event"]["category"] for r in rows] == ["security", "reports", "watchlist", "health"]
    assert len({r["id"] for r in rows}) == 4
    assert rows[0]["event"]["new_browser"]
    assert rows[1]["event"]["date_to"] == str(DAY)
    assert rows[2]["event"]["close"] == "3.000001"
    assert rows[3]["event"]["details"]["decline_pct"] == "12.75"
    assert not any(
        field in str(page)
        for field in ["browser_digest", "private", "user_id", "@example.org", "batch_id"]
    )
    assert inbox(client, limit=2, offset=2)["items"] == rows[2:]
    assert inbox(client, limit=2, offset=6)["items"] == []
    for item in rows:
        filtered = inbox(client, category=item["event"]["category"])
        assert filtered["items"] == [item]
        assert filtered["total"] == filtered["unread"] == 1


def test_reading_does_not_change_the_issue_or_schedule_and_can_be_reversed(client, db, events):
    rows = inbox(client)["items"]
    for i, row in enumerate(rows):
        change(client, row)
        change(client, row)
        assert count(client) == 3 - i
    assert inbox(client, unread_only=True)["items"] == []
    assert all(item["is_read"] for item in inbox(client)["items"])
    assert client.get("/portfolio/health/alerts").json()["active"] == 1
    db.expire_all()
    event, delivery, _, health = events
    assert health.resolved_on is None and health.email_status == "off"
    assert event.browser_digest == b"private"
    assert delivery.status == "sent" and delivery.attempts == 1
    for item in rows:
        change(client, item, False)
    assert inbox(client, unread_only=True)["items"] == rows


def test_read_state_is_shared_between_watchlist_and_inbox(client, events):
    item = inbox(client, category="watchlist")["items"][0]
    assert client.get("/watchlist/alerts").json()["unread"] == 1
    change(client, item)
    assert client.get("/watchlist/alerts").json()["unread"] == 0
    change(client, item, False)
    assert client.post("/watchlist/alerts/read", json={"ids": [events[2].id]}).status_code == 204
    assert count(client) == 3
    assert inbox(client, category="watchlist", unread_only=True)["total"] == 0


def test_bulk_actions_use_the_selected_category_and_snapshot_across_pages(
    client, events, owner, save
):
    save(security(owner, ActivityKind.SIGN_IN_FAILED))
    first = inbox(client, limit=1)
    arrived = save(security(owner, ActivityKind.PASSKEY_ADDED, created_at=datetime.now(UTC)))
    result = client.post(
        URL + "/read-all", json={"through": first["as_of"], "category": "security"}
    )
    assert result.status_code == 204
    assert count(client) == 4
    assert inbox(client, category="security")["unread"] == 1
    assert client.post(URL + "/read-all", json={"through": first["as_of"]}).status_code == 204
    page = inbox(client, unread_only=True)
    assert page["unread"] == page["total"] == count(client) == 1
    assert page["items"][0]["id"] == "security:" + str(arrived.id)
    assert client.post(URL + "/read-all", json={"through": page["as_of"]}).status_code == 204
    assert count(client) == 0


def test_notifications_and_mutations_are_private(db, owner, client_with_session, events, save):
    other = make_user(user_id=2)
    other.email = "second@example.org"
    save(other)
    rows = inbox(client_with_session(db, owner))["items"]
    client = client_with_session(db, other)
    assert count(client) == 0
    page = inbox(client, user_id=owner.id)
    assert page["total"] == 0
    for row in rows:
        response = client.patch(URL + "/" + row["id"], json={"is_read": True})
        assert response.status_code == 404
    assert client.post(URL + "/read-all", json={"through": page["as_of"]}).status_code == 204
    assert inbox(client_with_session(db, owner))["items"] == rows


def test_retention_and_security_filters_apply_to_reads_and_bulk_changes(db, save, client, owner):
    hidden = save(
        security(owner, created_at=NOW - RETENTION),
        security(owner, ActivityKind.SIGNED_IN, method=AuthMethod.PASSWORD),
        security(owner, ActivityKind.SIGNED_OUT),
    )
    visible = save(
        security(owner, ActivityKind.SIGNED_IN, method=AuthMethod.RECOVERY_CODE),
        security(owner, ActivityKind.SIGN_IN_FAILED),
        security(owner, ActivityKind.SESSIONS_REVOKED, sessions_ended=2),
    )
    page = inbox(client)
    assert {item["id"] for item in page["items"]} == {
        "security:" + str(event.id) for event in visible
    }
    assert count(client) == 3
    for event in hidden:
        assert (
            client.patch(URL + "/security:" + str(event.id), json={"is_read": True}).status_code
            == 404
        )
    assert client.post(URL + "/read-all", json={"through": page["as_of"]}).status_code == 204
    assert set(db.scalars(select(SecurityEvent.id).where(SecurityEvent.is_read))) == {
        e.id for e in visible
    }


@pytest.mark.parametrize("demo", [True, False])
def test_private_health_and_security_data_stays_hidden_for_shared_accounts(
    db, client, owner, events, monkeypatch, demo
):
    if demo:
        owner.email = make_user().email
        db.commit()
    else:
        monkeypatch.setattr(users, "PASSWORD_LOCKED_EMAILS", [owner.email])
    result = inbox(client)
    assert result["total"] == count(client) == 2
    assert {item["event"]["category"] for item in result["items"]} == {"reports", "watchlist"}
    for category, event in (("security", events[0]), ("health", events[3])):
        assert inbox(client, category=category)["items"] == []
        assert (
            client.patch(f"{URL}/{category}:{event.id}", json={"is_read": True}).status_code == 404
        )
    assert client.post(URL + "/read-all", json={"through": result["as_of"]}).status_code == 204
    db.expire_all()
    assert not events[0].is_read and not events[3].is_read


def test_legacy_watchlist_dates_and_final_report_outcomes(db, save, owner, client):
    stock = save(make_security("ABC"))
    old = save(price(owner, stock, is_read=True))
    db.execute(update(PriceAlert).where(PriceAlert.id == old.id).values(created_at=None))
    retry = save(
        report(owner, status=DeliveryStatus.RETRYING, next_retry_at=NOW + timedelta(minutes=5))
    )
    save(report(owner, "monthly", status=DeliveryStatus.FAILED))
    page = inbox(client)
    assert page["total"] == 2 and page["unread"] == 1
    legacy = inbox(client, category="watchlist")["items"][0]
    assert legacy["occurred_at"] is None and legacy["event"]["price_date"] == str(DAY)
    change(client, legacy, False)
    retry.status = DeliveryStatus.SENT
    retry.next_retry_at = None
    db.commit()
    reports = inbox(client, category="reports")
    assert reports["unread"] == reports["total"] == 2
    assert len({item["id"] for item in reports["items"]}) == 2
    assert client.post(URL + "/read-all", json={"through": reports["as_of"]}).status_code == 204
    assert count(client) == 0


def test_bad_input_cannot_modify_existing_items(client, events):
    page = inbox(client)
    identifier = page["items"][0]["id"]
    for params in ({"category": "other"}, {"offset": -1}, {"limit": 0}):
        assert client.get(URL, params=params).status_code == 422
    for data in ({"is_read": 1}, {"is_read": "false"}, {"is_read": True, "user_id": 2}, {}):
        assert client.patch(URL + "/" + identifier, json=data).status_code == 422
    assert client.patch(URL + "/unknown:1", json={"is_read": True}).status_code == 404
    for data in (
        {"through": NOW.replace(tzinfo=None).isoformat()},
        {"through": page["as_of"], "category": "all"},
        {"through": page["as_of"], "user_id": 2},
        {},
    ):
        assert client.post(URL + "/read-all", json=data).status_code == 422
    assert count(client) == 4
