from datetime import UTC, datetime, timedelta
from decimal import Decimal
from unittest.mock import Mock, patch

import pytest
from sqlalchemy import select

from app import config
from app.models import CashTransfer, PortfolioAlert, Role
from app.modules.health_alerts import delivery, service
from app.services import mail, users
from factories import MARKET_DAY as TODAY
from factories import buy, closes, make_security, make_user

pytestmark = pytest.mark.usefixtures("fixed_market_day")

PREFERENCES = "/portfolio/health/preferences"
FIRST = TODAY - timedelta(days=4)


@pytest.fixture
def owner(save):
    user = make_user()
    user.email = "alerts@example.org"
    return save(user)


@pytest.fixture
def client(owner, db, client_with_session):
    return client_with_session(db, owner)


@pytest.fixture
def mail_enabled(configured_mail, monkeypatch):
    monkeypatch.setenv("HEALTH_ALERT_EMAILS_ENABLED", "true")


@pytest.fixture
def outbox(mail_enabled, monkeypatch):
    send = Mock(return_value=True)
    monkeypatch.setattr(mail, "send", send)
    return send


def subscribe(client, *kinds):
    response = client.patch(PREFERENCES, json={"email_kinds": list(kinds)})
    assert response.status_code == 200
    assert response.json()["email_kinds"] == list(kinds)
    return response.json()


def check(db):
    service.record_health_alerts(db, TODAY)
    db.commit()
    return list(db.scalars(select(PortfolioAlert).order_by(PortfolioAlert.id)))


def deliver(db, now=None):
    return delivery.deliver_next(db, config.health_alert_mail(), now or datetime.now(UTC))


def deposit():
    return CashTransfer(
        kind="deposit",
        amount=Decimal(1000),
        currency="AUD",
        reference="private funding",
        effective_date=FIRST,
        recorded_by_id=1,
    )


@pytest.fixture
def invested(save):
    stock = make_security("BHP")
    save(
        stock,
        deposit(),
        buy(stock, "60", "10", on=FIRST),
        *closes(stock, {FIRST: "10", TODAY: "9"}),
    )
    return stock


@pytest.fixture
def queued(client, db, outbox, invested):
    subscribe(client, "drawdown", "concentration")
    rows = check(db)
    assert len(rows) == 2 and all(row.email_status == "pending" for row in rows)
    return rows


def test_sends_one_digest_per_new_breach_group_and_never_replays(
    db, queued, outbox, owner, app_events
):
    assert queued[0].batch_id == queued[1].batch_id
    assert len(check(db)) == 2
    assert deliver(db) == 1
    assert all(row.email_status == "sent" and row.attempts == 1 for row in queued)
    check(db)
    deliver(db)
    outbox.assert_called_once()
    _, recipient, subject, text = outbox.call_args.args
    assert recipient == owner.email
    assert "2 new portfolio health alerts" in subject
    assert "BHP" in text and "Drawdown reached 10.00%" in text
    assert "https://app.example.com/portfolio/alerts" in text
    assert "https://app.example.com/account#health-alerts" in text
    assert "private funding" not in text
    assert "BHP" in outbox.call_args.kwargs["html"]
    assert outbox.call_args.kwargs["job"] == "health_alert"
    assert outbox.call_args.kwargs["idempotency_key"].endswith(str(queued[0].batch_id))
    (log,) = app_events("mail_delivery")
    assert log["outcome"] == "sent" and log["job"] == "health_alert"
    assert owner.email not in str(log) and "BHP" not in str(log)


def test_partial_opt_out_and_limit_edits_cancel_only_affected_emails(client, queued, db, outbox):
    response = client.patch(PREFERENCES, json={"drawdown_limit_pct": "11.25"})
    assert response.json()["email_kinds"] == ["drawdown", "concentration"]
    assert subscribe(client, "concentration")["drawdown_limit_pct"] == "11.25"
    deliver(db)
    assert {row.details["kind"]: row.email_status for row in queued} == {
        "drawdown": "cancelled",
        "concentration": "sent",
    }
    assert "Drawdown" not in outbox.call_args.args[3]
    assert "1 new portfolio health alert" in outbox.call_args.args[2]


def test_opt_out_is_immediate_while_paused_and_enabling_does_not_backfill(
    client, queued, db, outbox, monkeypatch
):
    monkeypatch.setenv("HEALTH_ALERT_EMAILS_ENABLED", "false")
    assert not client.get(PREFERENCES).json()["email_available"]
    subscribe(client, "drawdown")
    assert {row.details["kind"]: row.email_status for row in queued} == {
        "drawdown": "pending",
        "concentration": "cancelled",
    }
    subscribe(client)
    assert all(row.email_status == "cancelled" for row in queued)
    monkeypatch.setenv("HEALTH_ALERT_EMAILS_ENABLED", "true")
    subscribe(client, "drawdown", "concentration")
    check(db)
    deliver(db)
    outbox.assert_not_called()


@pytest.mark.parametrize("reason", ["expired", "locked", "inactive", "stale"])
def test_worker_rechecks_recipient_and_freshness(
    owner, db, queued, outbox, monkeypatch, save, reason
):
    now = datetime.now(UTC)
    if reason == "expired":
        now += mail.MAX_AGE
    elif reason == "locked":
        monkeypatch.setattr(users, "PASSWORD_LOCKED_EMAILS", [owner.email])
    elif reason == "inactive":
        owner.is_active = False
        save(owner)
    else:
        monkeypatch.setattr(delivery, "market_today", lambda: TODAY + timedelta(days=9))
    deliver(db, now)
    outbox.assert_not_called()
    assert all(row.email_status == "cancelled" for row in queued)


def test_worker_skips_cash_shortfall_after_correction_and_keeps_missing_price(
    client, outbox, db, save
):
    stock = make_security("BHP")
    save(stock, buy(stock, "1", "10", on=FIRST))
    subscribe(client, "cash_shortfall", "missing_price")
    rows = check(db)
    save(deposit())
    deliver(db)
    assert {row.details["kind"]: row.email_status for row in rows} == {
        "missing_price": "sent",
        "cash_shortfall": "cancelled",
    }
    assert "no closing price" in outbox.call_args.args[3]
    assert "below zero" not in outbox.call_args.args[3]


def test_worker_retries_one_batch_with_a_stable_key_and_stops_after_three_attempts(
    db, queued, outbox
):
    outbox.return_value = False
    now = datetime.now(UTC)
    deliver(db, now)
    assert all(row.next_attempt_at == now + timedelta(minutes=5) for row in queued)
    deliver(db, now + timedelta(minutes=4))
    outbox.assert_called_once()
    deliver(db, now + timedelta(minutes=5))
    assert all(row.next_attempt_at == now + timedelta(minutes=25) for row in queued)
    deliver(db, now + timedelta(minutes=25))
    assert all(row.attempts == 3 and row.email_status == "failed" for row in queued)
    deliver(db, now + timedelta(minutes=60))
    assert len({call.kwargs["idempotency_key"] for call in outbox.call_args_list}) == 1
    assert outbox.call_count == 3


def test_no_backfill_and_no_cross_account_delivery(
    owner, save, db, client_with_session, mail_enabled, invested
):
    second = make_user(Role.OPERATIONS, user_id=2)
    second.email = "other@example.org"
    save(second)
    subscribe(client_with_session(db, owner), "drawdown")
    subscribe(client_with_session(db, second), "concentration")
    check(db)
    subscribe(client_with_session(db, second), "concentration", "drawdown")
    check(db)
    with patch("smtplib.SMTP") as smtp:
        for _ in range(3):
            deliver(db)
    sent = smtp.return_value.send_message
    assert sent.call_count == 2
    messages = {}
    for call in sent.call_args_list:
        message = call.args[0]
        recipient = str(message["To"])
        assert call.kwargs["to_addrs"] == [recipient]
        messages[recipient] = message
    for part in ("plain", "html"):
        first_body = messages[owner.email].get_body((part,)).get_content()
        second_body = messages[second.email].get_body((part,)).get_content()
        assert "Drawdown" in first_body and "BHP" not in first_body
        assert "Drawdown" not in second_body and "BHP" in second_body
