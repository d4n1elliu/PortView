from datetime import date, timedelta
from decimal import Decimal
from unittest.mock import patch

import pytest
from sqlalchemy import delete, select
from sqlalchemy.exc import SQLAlchemyError

from app import config
from app.domain.pricing import DailyClose
from app.models import Price, PriceAlertEmail, Role, StockSplit, WatchlistEntry
from app.modules.watchlist import price_alert_mail
from app.services.price_refresh import refresh_prices
from factories import closes, make_security, make_user, sign_in

START = date(2026, 12, 14)
ALERTS = "/watchlist/alerts"
EMAIL = ALERTS + "/email"


@pytest.fixture
def mail_enabled(monkeypatch):
    monkeypatch.setenv("PRICE_ALERT_EMAILS_ENABLED", "true")
    monkeypatch.setenv("SMTP_HOST", "smtp.example.com")
    monkeypatch.setenv("SMTP_USERNAME", "mailer")
    monkeypatch.setenv("SMTP_PASSWORD", "test-only")
    monkeypatch.setenv("SMTP_FROM", "alerts@example.com")
    monkeypatch.setattr(config, "CORS_ORIGINS", ["https://app.example.com"])
    monkeypatch.setattr(price_alert_mail, "market_today", lambda: START)


@pytest.fixture
def queued(account, db, mail_enabled):
    client, _, _ = account
    assert client.put(EMAIL, json={"enabled": True}).status_code == 200
    target(client, "10", "at_or_below")
    refresh(db, 0, {0: "9.123456"})
    return db.scalars(select(PriceAlertEmail)).one()


@pytest.fixture
def account(db, save, client_with_session, monkeypatch):
    monkeypatch.setattr("app.modules.watchlist.service.market_today", lambda: START)
    user, stock = save(make_user(), make_security("BHP"))
    client = client_with_session(db)
    sign_in(client, Role.ANALYST)
    return client, user, stock


def target(client, price="10", direction="at_or_above"):
    data = {"direction": direction, "price": price} if price else None
    assert client.put("/watchlist/BHP", json={"target": data}).status_code == 204


def refresh(db, day, values):
    class Provider:
        def fetch_closes(self, ticker, start, end):
            return [DailyClose(START + timedelta(days=n), Decimal(p)) for n, p in values.items()]

    result = refresh_prices(db, Provider(), START + timedelta(days=day))
    assert not result.failed
    return result


def alerts(client, **params):
    response = client.get(ALERTS, params=params)
    assert response.status_code == 200
    assert response.headers["cache-control"] == "no-store"
    return response.json()


def test_only_new_crossings_alert_and_history_survives_edits_and_removal(account, db):
    client, _, _ = account
    target(client)
    for _ in range(2):
        assert not refresh(db, 1, {-1: "12", 0: "10", 1: "11"}).needs_attention
    assert alerts(client)["total"] == 1
    refresh(db, 4, {2: "9.999999", 3: "10.000001", 4: "8"})
    target(client, "99")
    assert client.delete("/watchlist/BHP").status_code == 204
    result = alerts(client)
    assert result["unread"] == result["total"] == 2
    newest, first = result["items"]
    assert [newest["price_date"], first["price_date"]] == ["2026-12-17", "2026-12-14"]
    assert newest["target"]["direction"] == "at_or_above"
    assert Decimal(newest["target"]["price"]) == Decimal(first["close"]) == 10
    assert Decimal(newest["close"]) == Decimal("10.000001")
    assert newest["currency"] == "AUD" and newest["ticker"] == "BHP"
    assert alerts(client, offset=1, limit=1)["items"] == [first]
    for _ in range(2):
        assert client.post(ALERTS + "/read", json={"ids": [first["id"]]}).status_code == 204
    assert alerts(client, unread_only=True)["items"] == [newest]
    result = alerts(client)
    assert result["unread"] == 1 and result["items"][1]["is_read"]


def test_ticker_search_matches_literal_fragments_before_paging_and_counting(account, db, save):
    client, _, _ = account
    save(make_security("CBA"))
    target(client)
    assert (
        client.put(
            "/watchlist/CBA", json={"target": {"direction": "at_or_above", "price": "10"}}
        ).status_code
        == 204
    )
    refresh(db, 0, {0: "11"})
    refresh(db, 2, {1: "9", 2: "12"})
    page = alerts(client, ticker=" hp ", limit=1, offset=1)
    assert page["total"] == page["unread"] == 2
    (first,) = page["items"]
    assert first["ticker"] == "BHP" and first["price_date"] == str(START)
    assert client.post(ALERTS + "/read", json={"ids": [first["id"]]}).status_code == 204
    assert alerts(client, ticker="bh", unread_only=True)["total"] == 1
    assert alerts(client, ticker="CBA")["unread"] == 2
    assert alerts(client, ticker="%")["total"] == 0
    assert client.get(ALERTS, params={"ticker": "a" * 13}).status_code == 422


def test_account_cannot_read_or_acknowledge_someone_elses_alerts(account, db, save):
    client, _, _ = account
    target(client, "20", "at_or_below")
    refresh(db, 0, {0: "20"})
    alert = alerts(client)["items"][0]
    save(make_user(Role.OPERATIONS, 2))
    sign_in(client, Role.OPERATIONS)
    assert alerts(client)["total"] == 0
    assert client.post(ALERTS + "/read", json={"ids": [alert["id"]]}).status_code == 204
    sign_in(client, Role.ANALYST)
    assert alerts(client)["unread"] == 1
    for ids in ([], [-1], [True], list(range(1, 102))):
        assert client.post(ALERTS + "/read", json={"ids": ids}).status_code == 422


def test_alerts_require_a_session(db, client_with_session):
    client = client_with_session(db)
    assert client.get(ALERTS).status_code == 401
    assert client.post(ALERTS + "/read", json={"ids": [1]}).status_code == 401
    assert client.get(EMAIL).status_code == 401
    assert client.put(EMAIL, json={"enabled": True}).status_code == 401


def test_email_is_private_and_only_queues_new_crossings(account, db, save, mail_enabled):
    client, _, _ = account
    response = client.get(EMAIL)
    assert response.headers["cache-control"] == "no-store"
    assert response.json() == {"enabled": False, "available": True}
    target(client)
    refresh(db, 0, {0: "11"})
    assert db.scalar(select(PriceAlertEmail)) is None
    for body in (
        {"enabled": 1},
        {"enabled": "yes"},
        {"enabled": True, "email": "other@example.com"},
    ):
        assert client.put(EMAIL, json=body).status_code == 422
    assert client.put(EMAIL, json={"enabled": True}).json() == {"enabled": True, "available": True}
    save(make_user(Role.OPERATIONS, 2))
    sign_in(client, Role.OPERATIONS)
    assert client.get(EMAIL).json()["enabled"] is False
    target(client)
    for _ in range(2):
        refresh(db, 3, {1: "9", 2: "10", 3: "12"})
    assert alerts(client)["total"] == 1
    assert client.put(EMAIL, json={"enabled": False}).status_code == 200
    sign_in(client, Role.ANALYST)
    history = alerts(client)
    assert history["unread"] == 2
    queued = db.scalars(select(PriceAlertEmail)).one()
    assert queued.alert_id == history["items"][0]["id"]
    assert queued.status == "pending" and queued.attempts == 0
    assert client.get(EMAIL).json()["enabled"] is True
    for enabled in (False, True):
        assert client.put(EMAIL, json={"enabled": enabled}).status_code == 200
    assert db.scalars(select(PriceAlertEmail)).one().status == "cancelled"
    assert alerts(client) == history


@pytest.mark.parametrize("unavailable", ["locked", "unconfigured", "disabled"])
def test_can_always_turn_off_email(account, mail_enabled, monkeypatch, unavailable):
    client, user, _ = account
    assert client.put(EMAIL, json={"enabled": True}).status_code == 200
    if unavailable == "locked":
        monkeypatch.setattr("app.services.users.PASSWORD_LOCKED_EMAILS", [user.email])
    elif unavailable == "unconfigured":
        monkeypatch.delenv("SMTP_PASSWORD")
    else:
        monkeypatch.setenv("PRICE_ALERT_EMAILS_ENABLED", "false")
    assert client.get(EMAIL).json() == {"enabled": True, "available": False}
    assert client.put(EMAIL, json={"enabled": False}).json() == {
        "enabled": False,
        "available": False,
    }
    assert client.put(EMAIL, json={"enabled": True}).status_code == 403


def test_sends_one_email_per_crossing_independent_of_read_state(account, db, queued):
    client, user, _ = account
    assert client.post(ALERTS + "/read", json={"ids": [queued.alert_id]}).status_code == 204
    settings = config.price_alert_mail()
    now = queued.created_at + timedelta(seconds=1)
    with patch("smtplib.SMTP") as smtp:
        send = smtp.return_value.send_message
        for _ in range(2):
            price_alert_mail.deliver_next(db, settings, now)
        send.assert_called_once()
        message = send.call_args.args[0]
        assert send.call_args.kwargs["to_addrs"] == [user.email]
        assert message["To"] == user.email and message["From"] == settings.sender
        assert "PortView" in message["Subject"] and "BHP" in message["Subject"]
        for part in ("plain", "html"):
            content = message.get_body(preferencelist=(part,)).get_content()
            assert "AUD 9.123456" in content and "at or below AUD 10.00" in content
            assert "14 Dec 2026" in content
            assert "https://app.example.com/watchlist/alerts" in content
            assert "https://app.example.com/account" in content
        assert queued.status == "sent" and queued.sent_at == now and queued.attempts == 1
        assert alerts(client)["unread"] == 0
        refresh(db, 2, {1: "11", 2: "10"})
        with patch.object(price_alert_mail, "market_today", return_value=START + timedelta(days=2)):
            price_alert_mail.deliver_next(db, settings, now + timedelta(minutes=1))
        assert send.call_count == 2
        assert message["Resend-Idempotency-Key"] != send.call_args.args[0]["Resend-Idempotency-Key"]
    assert alerts(client)["unread"] == 1


@pytest.mark.parametrize("recovered", [True, False])
def test_retries_are_bounded_and_keep_the_same_delivery_key(db, queued, recovered, app_events):
    settings = config.price_alert_mail()
    now = queued.created_at
    error = OSError("private recipient")
    with patch("smtplib.SMTP") as smtp:
        send = smtp.return_value.send_message
        send.side_effect = [error, error, None if recovered else error]
        for minutes in (0, 1, 5, 7, 25, 60):
            price_alert_mail.deliver_next(db, settings, now + timedelta(minutes=minutes))
            if minutes == 1:
                assert send.call_count == 1 and queued.status == "pending"
            if minutes == 7:
                assert send.call_count == 2
        assert send.call_count == queued.attempts == 3
        assert {call.args[0]["Resend-Idempotency-Key"] for call in send.call_args_list} == {
            f"portview/price-alert/{queued.alert_id}"
        }
    assert queued.status == ("sent" if recovered else "failed")
    assert (queued.sent_at is not None) == recovered
    deliveries = app_events("mail_delivery")
    assert [entry["outcome"] for entry in deliveries] == ["retrying", "retrying", queued.status]
    assert [entry["attempts"] for entry in deliveries] == [1, 2, 3]
    assert all(entry["job"] == "price_alert" for entry in deliveries)
    assert deliveries[-1]["level"] == ("INFO" if recovered else "ERROR")
    assert "private recipient" not in str(app_events())


@pytest.mark.parametrize(
    "reason",
    [
        "expired",
        "inactive",
        "locked",
        "opted_out",
        "stale",
        "missing",
        "corrected",
        "split",
        "edited",
        "removed",
    ],
)
def test_rechecks_eligibility_before_sending(account, db, save, queued, monkeypatch, reason):
    client, user, stock = account
    now = queued.created_at
    if reason == "expired":
        now += timedelta(days=1)
    elif reason == "inactive":
        user.is_active = False
    elif reason == "locked":
        monkeypatch.setattr("app.services.users.PASSWORD_LOCKED_EMAILS", [user.email])
    elif reason == "opted_out":
        user.price_alert_emails = False
    elif reason == "stale":
        monkeypatch.setattr(price_alert_mail, "market_today", lambda: START + timedelta(days=7))
    elif reason == "missing":
        db.execute(delete(Price))
    elif reason == "corrected":
        db.scalar(select(Price)).close = Decimal("11")
    elif reason == "split":
        save(
            StockSplit(
                security=stock,
                effective_date=START,
                new_units=2,
                old_units=1,
                recorded_by_id=user.id,
            )
        )
    elif reason == "edited":
        target(client, "8", "at_or_below")
    elif reason == "removed":
        assert client.delete("/watchlist/BHP").status_code == 204
    db.commit()
    with patch("smtplib.SMTP") as smtp:
        price_alert_mail.deliver_next(db, config.price_alert_mail(), now)
        smtp.assert_not_called()
    assert queued.status == "cancelled" and queued.attempts == 0


def test_existing_met_target_and_stale_closes_do_not_create_false_alerts(account, db, save):
    client, _, stock = account
    save(*closes(stock, {START: "11"}))
    target(client)
    refresh(db, 1, {1: "12"})
    assert alerts(client)["total"] == 0
    refresh(db, 2, {2: "9"})
    refresh(db, 12, {3: "12"})
    assert alerts(client)["total"] == 0
    refresh(db, 13, {13: "13"})
    assert alerts(client)["total"] == 1


def test_pre_migration_target_starts_at_last_stored_close(account, db, save):
    client, user, stock = account
    save(
        WatchlistEntry(
            user_id=user.id,
            security_id=stock.id,
            split_ids=[],
            target_price=Decimal("10"),
            direction="at_or_above",
        ),
        *closes(stock, {START: "11"}),
    )
    refresh(db, 1, {1: "12"})
    assert alerts(client)["total"] == 0
    refresh(db, 3, {2: "8", 3: "10"})
    assert alerts(client)["total"] == 1


def test_split_review_and_inactive_accounts_pause_alerts(account, db, save):
    client, user, stock = account
    target(client, "10", "at_or_below")
    save(
        StockSplit(
            security=stock, effective_date=START, new_units=2, old_units=1, recorded_by_id=user.id
        )
    )
    refresh(db, 0, {0: "9"})
    assert alerts(client)["total"] == 0
    target(client, "8", "at_or_below")
    user.is_active = False
    save(user)
    refresh(db, 1, {1: "7"})
    user.is_active = True
    save(user)
    assert alerts(client)["total"] == 0
    target(client, None)
    refresh(db, 2, {2: "6"})
    assert alerts(client)["total"] == 0


def test_alert_failure_keeps_prices_and_retries_without_logging_sensitive_data(
    account, db, monkeypatch, caplog
):
    client, _, _ = account
    target(client)

    def fail(*args):
        raise SQLAlchemyError("private target")

    with monkeypatch.context() as patch:
        patch.setattr("app.services.price_refresh.record_price_alerts", fail)
        assert refresh(db, 0, {0: "11"}).needs_attention
    assert "private target" not in caplog.text
    assert db.scalar(select(Price.close)) == 11
    assert alerts(client)["total"] == 0
    refresh(db, 0, {0: "11"})
    assert alerts(client)["total"] == 1
