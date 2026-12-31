from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from unittest.mock import patch

import pytest
from sqlalchemy import delete, select

from app import config
from app.models import (
    AllocationPlan,
    BenchmarkPrice,
    CashTransfer,
    IncomePayment,
    Price,
    ReportDelivery,
    ReportSubscription,
    Role,
)
from app.portfolio_scope import current_owner, portfolio_for
from app.services.portfolio_report import build_report
from app.services.report_schedule import deliver_next
from factories import buy, closes, make_security, make_user, sign_in

URL = "/portfolio/reports"
PREVIEW = URL + "/preview"
HISTORY = URL + "/history"
ORIGIN = "https://app.example.com"
OPEN = date(2026, 3, 13)
START = date(2026, 3, 16)
END = date(2026, 3, 22)
DUE = datetime(2026, 3, 22, 21, tzinfo=UTC)
WEEKLY = {"frequency": "weekly", "enabled": True}


@pytest.fixture
def account(db, save, client_with_session, monkeypatch):
    monkeypatch.setenv("PORTFOLIO_REPORTS_ENABLED", "true")
    monkeypatch.setenv("SMTP_HOST", "smtp.example.com")
    monkeypatch.setenv("SMTP_USERNAME", "test")
    monkeypatch.setenv("SMTP_PASSWORD", "test-only")
    monkeypatch.setenv("SMTP_FROM", "reports@example.com")
    monkeypatch.setattr(config, "CORS_ORIGINS", [ORIGIN])
    monkeypatch.setattr("app.services.statement.market_today", lambda: date(2026, 4, 2))
    monkeypatch.setattr("app.services.portfolio_report.market_today", lambda: date(2026, 4, 2))
    user = save(make_user())
    client = client_with_session(db)
    sign_in(client, Role.ANALYST)
    return client, user


def deposit(user, currency, amount):
    return CashTransfer(
        kind="deposit",
        amount=Decimal(amount),
        effective_date=OPEN,
        currency=currency,
        reference="private funding note",
        recorded_by=user,
    )


@pytest.fixture
def subscription(account, save):
    _, user = account
    save(deposit(user, "AUD", "300"))
    return save(
        ReportSubscription(
            user_id=user.id, frequency="weekly", scheduled_for=DUE, next_attempt_at=DUE
        )
    )


@pytest.fixture
def portfolio(account, save, subscription):
    _, user = account
    bhp, abc, vas = save(make_security("BHP"), make_security("ABC"), make_security("VAS"))
    days = [OPEN, *(START + timedelta(days=i) for i in range(5))]
    save(
        buy(bhp, "10", "10", on=OPEN),
        buy(abc, "10", "10", on=OPEN),
        *closes(bhp, dict(zip(days, ["10", "8", "9", "11", "12", "13"], strict=True))),
        *closes(abc, dict(zip(days, ["10", "10", "10", "10", "10", "8"], strict=True))),
        *(
            BenchmarkPrice(security_id=vas.id, price_date=day, adjusted_close=Decimal(100 + i))
            for i, day in enumerate(days)
        ),
        IncomePayment(
            security=bhp, paid_on=days[-1], kind="dividend", amount=Decimal("2"), recorded_by=user
        ),
        *closes(bhp, {END + timedelta(days=1): "999"}),
        buy(abc, "1", "999", on=END + timedelta(days=1)),
    )
    return bhp, abc


def test_preferences_require_login_and_only_accept_a_frequency_and_boolean(
    db, client_with_session, save
):
    client = client_with_session(db)
    assert client.get(URL).status_code == 401
    assert client.get(PREVIEW).status_code == 401
    assert client.get(HISTORY).status_code == 401
    assert client.put(URL, json=WEEKLY).status_code == 401
    save(make_user())
    sign_in(client, Role.ANALYST)
    for data in (
        {"enabled": 1},
        {"enabled": "true"},
        {"frequency": "daily"},
        {"email": "other@example.com"},
        {"user_id": 2},
    ):
        assert client.put(URL, json=WEEKLY | data).status_code == 422


def test_preferences_are_private_independent_and_idempotent(account, save, db):
    client, user = account
    response = client.get(URL)
    assert response.headers["cache-control"] == "no-store"
    assert response.json() == {
        "weekly": None,
        "monthly": None,
        "timezone": "Australia/Sydney",
        "available": True,
    }
    weekly = client.put(URL, json=WEEKLY).json()["weekly"]
    assert weekly["next_attempt_at"] and weekly["last_sent_at"] is None
    both = client.put(URL, json={"frequency": "monthly", "enabled": True}).json()
    assert both["weekly"] == weekly and both["monthly"]
    assert client.put(URL, json=WEEKLY).json() == both
    assert not user.price_alert_emails
    save(make_user(Role.OPERATIONS, 2))
    sign_in(client, Role.OPERATIONS)
    assert client.get(URL).json()["weekly"] is None
    client.put(URL, json=WEEKLY | {"enabled": False})
    sign_in(client, Role.ANALYST)
    assert client.get(URL).json() == both
    assert client.put(URL, json=WEEKLY | {"enabled": False}).json() == both | {"weekly": None}
    assert db.scalars(select(ReportSubscription)).one().frequency == "monthly"


@pytest.mark.parametrize("reason", ["locked", "disabled", "unconfigured"])
def test_owners_can_cancel_while_delivery_is_unavailable(
    account, subscription, monkeypatch, db, reason
):
    client, user = account
    if reason == "locked":
        monkeypatch.setattr("app.services.users.PASSWORD_LOCKED_EMAILS", [user.email])
    elif reason == "disabled":
        monkeypatch.setenv("PORTFOLIO_REPORTS_ENABLED", "false")
    else:
        monkeypatch.delenv("SMTP_PASSWORD")
    assert not client.get(URL).json()["available"]
    assert client.put(URL, json=WEEKLY | {"enabled": False}).json()["weekly"] is None
    assert client.put(URL, json=WEEKLY).status_code == 403
    assert db.scalar(select(ReportSubscription)) is None


def test_report_uses_completed_periods_and_period_end_limits(db, save, portfolio, account):
    _, user = account
    for revision, created, limit in [(1, DUE - timedelta(days=1), "30"), (2, DUE, "95")]:
        save(
            AllocationPlan(
                currency="AUD",
                targets={"BHP": "30"},
                revision=revision,
                drift_limit_pp=Decimal(5),
                concentration_limit_pct=Decimal(limit),
                recorded_by=user,
                created_at=created,
            )
        )
    report = build_report(db, START, END, "weekly", ORIGIN)
    assert "16 Mar 2026 – 22 Mar 2026" in report.subject
    assert "Closing value 312.00" in report.text
    assert "Holdings 210.00 · Cash 102.00" in report.text
    assert "Net dividends and distributions 2.00" in report.text
    assert "Period P&L 12.00" in report.text
    assert "Best by P&L BHP 32.00 · Worst by P&L ABC -20.00" in report.text
    assert "Time-weighted total return +6.00% · VAS +5.00%" in report.text
    assert "Money-weighted return +4.00% including cash" in report.text
    assert "Money-weighted return +4.00% including cash" in report.html
    assert "Maximum drawdown -10.00%" in report.text
    assert "Annualised volatility " in report.text
    assert "above the 30.00% limit" in report.text
    assert "percentage points from its 30.00% target" in report.text
    assert "private funding note" not in report.text + report.html
    assert "P&amp;L" in report.html and f"{ORIGIN}/account" in report.html


def test_preview_matches_email_without_smtp_or_subscription(account, portfolio, db, monkeypatch):
    client, _ = account
    assert client.put(URL, json=WEEKLY | {"enabled": False}).status_code == 200
    monkeypatch.delenv("SMTP_PASSWORD")
    with patch("app.services.mail.send") as send:
        response = client.get(PREVIEW, params={"on": "2026-03-18"})
    send.assert_not_called()
    assert response.status_code == 200
    assert response.headers["cache-control"] == "no-store"
    data = response.json()
    assert (data["date_from"], data["date_to"]) == (START.isoformat(), END.isoformat())
    assert data["latest_end"] == "2026-03-29"
    (section,) = data["sections"]
    assert section["currency"] == "AUD"
    assert Decimal(section["closing"]) == 312 and Decimal(section["pnl"]) == 12
    assert not section["warnings"]
    email = build_report(db, START, END, "weekly", ORIGIN)
    assert f"{ORIGIN}/reports?frequency=weekly&on={END}" in email.text
    assert f"{ORIGIN}/reports?frequency=weekly&amp;on={END}" in email.html
    for key in ("performance", "highlights", "allocation"):
        assert section[key] and all(line in email.text for line in section[key])
    assert db.scalar(select(ReportSubscription)) is None
    assert "private funding note" not in response.text
    assert client.get(HISTORY).json()["items"] == []


@pytest.mark.parametrize(
    "frequency,today,start,end",
    [
        ("weekly", date(2026, 1, 5), "2025-12-29", "2026-01-04"),
        ("monthly", date(2024, 3, 1), "2024-02-01", "2024-02-29"),
        ("monthly", date(2026, 1, 31), "2025-12-01", "2025-12-31"),
    ],
)
def test_preview_defaults_to_last_completed_market_period(
    account, monkeypatch, frequency, today, start, end
):
    client, _ = account
    monkeypatch.setattr("app.services.portfolio_report.market_today", lambda: today)
    data = client.get(PREVIEW, params={"frequency": frequency}).json()
    assert data == {
        "frequency": frequency,
        "date_from": start,
        "date_to": end,
        "latest_end": end,
        "sections": [],
    }


@pytest.mark.parametrize(
    "params",
    [
        {"frequency": "yearly"},
        {"on": "2025-02-29"},
        {"on": "2026-03-30"},
        {"frequency": "monthly", "on": "2026-04-01"},
        {"on": "9999-12-31"},
    ],
)
def test_preview_rejects_invalid_and_incomplete_periods(account, params):
    client, _ = account
    assert client.get(PREVIEW, params=params).status_code == 422


def test_currencies_and_income_do_not_mix_and_benchmark_gaps_are_flagged(
    db, save, portfolio, account
):
    _, user = account
    usd = make_security("USD&CO")
    usd.currency = "USD"
    save(
        usd,
        deposit(user, "USD", "100"),
        buy(usd, "1", "100", on=OPEN),
        *closes(usd, {OPEN: "100", START + timedelta(days=4): "100"}),
        IncomePayment(
            security=usd, paid_on=START, kind="distribution", amount=Decimal("3"), recorded_by=user
        ),
    )
    db.execute(delete(BenchmarkPrice).where(BenchmarkPrice.price_date == START))
    report = build_report(db, START, END, "weekly", ORIGIN)
    aud, usd = report.text.split("\nUSD\n")
    assert "Closing value 312.00" in aud and "+6.00% · VAS unavailable" in aud
    assert "Closing value 103.00" in usd and "+3.00% · VAS unavailable" in usd
    assert "USD&amp;CO" in report.html and "USD&CO" not in report.html
    client, _ = account
    sections = client.get(PREVIEW, params={"on": END.isoformat()}).json()["sections"]
    assert {s["currency"]: Decimal(s["closing"]) for s in sections} == {"AUD": 312, "USD": 103}


@pytest.mark.parametrize("stale", [True, False])
def test_missing_or_stale_prices_withhold_performance_and_allocation(db, portfolio, stale, account):
    bhp, _ = portfolio
    query = delete(Price).where(Price.security_id == bhp.id)
    db.execute(query.where(Price.price_date > OPEN) if stale else query)
    text = build_report(db, START, END, "weekly", ORIGIN).text
    assert "Stale or missing prices for BHP" in text
    assert "Best by" not in text and "Time-weighted" not in text
    assert "Money-weighted" not in text
    assert "Allocation checks need" in text
    client, _ = account
    (section,) = client.get(PREVIEW, params={"on": START.isoformat()}).json()["sections"]
    assert section["pnl"] is None and section["warnings"]
    assert not section["performance"] and not section["highlights"]
    if not stale:
        assert "Closing value unavailable" in text


def test_report_uses_only_in_period_transfers_for_each_currency(account, portfolio, save, db):
    client, user = account
    mid = deposit(user, "AUD", "300")
    mid.effective_date = date(2026, 3, 19)
    future = deposit(user, "AUD", "1000")
    future.effective_date = END + timedelta(days=1)
    save(mid, future, deposit(user, "USD", "200"))
    sections = client.get(PREVIEW, params={"on": END.isoformat()}).json()["sections"]
    lines = {s["currency"]: s["performance"][0] for s in sections}
    assert lines["USD"] == "Money-weighted return +0.00% including cash"
    assert lines["AUD"] == "Money-weighted return +2.81% including cash"
    assert lines["AUD"] in build_report(db, START, END, "weekly", ORIGIN).text


def test_due_mail_only_goes_to_owner_once_and_advances(db, account, subscription, portfolio):
    client, user = account
    settings = config.portfolio_report_mail()
    with patch("smtplib.SMTP") as smtp:
        deliver_next(db, settings, DUE - timedelta(minutes=1))
        smtp.assert_not_called()
        for _ in range(2):
            deliver_next(db, settings, DUE)
    sent = smtp.return_value.send_message
    sent.assert_called_once()
    message = sent.call_args.args[0]
    assert sent.call_args.kwargs["to_addrs"] == [user.email]
    assert message["To"] == user.email
    assert message["Resend-Idempotency-Key"] == f"portview/report/{user.id}/weekly/{END}"
    assert "Closing value 312.00" in message.get_body(("plain",)).get_content()
    assert f"{ORIGIN}/dashboard" in message.get_body(("html",)).get_content()
    assert subscription.scheduled_for == DUE + timedelta(days=7)
    assert datetime.fromisoformat(client.get(URL).json()["weekly"]["last_sent_at"]) == DUE


def test_scheduled_reports_use_the_recipients_portfolio(db, save, account, subscription):
    _, team = account
    personal = save(make_user(Role.PERSONAL, 2))
    with portfolio_for(db, personal):
        save(deposit(personal, "AUD", "875"))
    save(
        ReportSubscription(
            user_id=personal.id, frequency="weekly", scheduled_for=DUE, next_attempt_at=DUE
        )
    )
    with patch("app.services.mail.send", return_value=True) as send:
        for _ in range(2):
            deliver_next(db, config.portfolio_report_mail(), DUE)
    reports = {call.args[1]: call.args[3] for call in send.call_args_list}
    assert "Closing value 300.00" in reports[team.email]
    assert "Closing value 875.00" in reports[personal.email]
    assert current_owner(db) is None


def test_history_is_private_and_survives_cancelling_a_schedule(db, save, account, subscription):
    client, user = account
    with patch("app.services.mail.send", return_value=True):
        deliver_next(db, config.portfolio_report_mail(), DUE)
    assert client.put(URL, json=WEEKLY | {"enabled": False}).status_code == 200
    result = client.get(HISTORY)
    assert result.headers["cache-control"] == "no-store"
    assert result.json()["total"] == 1
    (delivery,) = result.json()["items"]
    assert datetime.fromisoformat(delivery.pop("updated_at")) == DUE
    assert delivery == {
        "frequency": "weekly",
        "date_from": START.isoformat(),
        "date_to": END.isoformat(),
        "attempts": 1,
        "status": "sent",
        "next_retry_at": None,
    }
    assert user.email not in result.text and "private funding note" not in result.text
    save(make_user(Role.OPERATIONS, 2))
    sign_in(client, Role.OPERATIONS)
    other = client.get(HISTORY, params={"user_id": user.id}).json()
    assert other["items"] == [] and other["total"] == 0


def test_generation_error_records_only_the_outcome_and_moves_on(db, account, subscription, caplog):
    client, _ = account
    with (
        patch("app.services.report_schedule.build_report", side_effect=ValueError("private data")),
        patch("app.services.mail.send") as send,
    ):
        deliver_next(db, config.portfolio_report_mail(), DUE)
    send.assert_not_called()
    response = client.get(HISTORY)
    assert "private data" not in response.text + caplog.text
    (record,) = response.json()["items"]
    assert record["status"] == "invalid" and record["attempts"] == 0
    assert subscription.scheduled_for > DUE


def test_deposit_and_pending_income_are_separate_from_investment_returns(
    db, save, portfolio, account
):
    bhp, _ = portfolio
    _, user = account
    funding = deposit(user, "AUD", "250")
    funding.effective_date = START
    save(funding)
    text = build_report(db, START, END, "weekly", ORIGIN).text
    assert "Opening value 300.00 · Closing value 562.00" in text
    assert "Deposits 250.00" in text and "Period P&L 12.00" in text
    assert "Time-weighted total return +6.00%" in text
    save(
        IncomePayment(
            security=bhp, paid_on=END, kind="dividend", amount=Decimal("1"), recorded_by=user
        )
    )
    text = build_report(db, START, END, "weekly", ORIGIN).text
    assert "Net dividends and distributions 3.00" in text
    assert "Period P&L 13.00" in text and "Time-weighted" not in text
    assert "until valuations cover the period’s income" in text


def test_month_start_on_monday_sends_one_of_each_to_the_same_account(
    db, account, save, subscription, monkeypatch
):
    _, user = account
    monkeypatch.setattr("app.services.statement.market_today", lambda: date(2026, 6, 1))
    due = datetime(2026, 5, 31, 22, tzinfo=UTC)
    subscription.scheduled_for = subscription.next_attempt_at = due
    monthly = save(
        ReportSubscription(
            user_id=user.id, frequency="monthly", scheduled_for=due, next_attempt_at=due
        )
    )
    with patch("app.services.mail.send", return_value=True) as send:
        for _ in range(3):
            deliver_next(db, config.portfolio_report_mail(), due)
    assert send.call_count == 2
    keys = {call.kwargs["idempotency_key"] for call in send.call_args_list}
    assert keys == {
        f"portview/report/{user.id}/{frequency}/2026-05-31" for frequency in ("weekly", "monthly")
    }
    subjects = {call.args[2] for call in send.call_args_list}
    assert any("01 May 2026 – 31 May 2026" in title for title in subjects)
    assert any("25 May 2026 – 31 May 2026" in title for title in subjects)
    assert subscription.scheduled_for == due + timedelta(days=7)
    assert monthly.scheduled_for == due + timedelta(days=30)
    client, _ = account
    first = client.get(HISTORY, params={"limit": 1}).json()
    second = client.get(HISTORY, params={"limit": 1, "offset": 1}).json()
    assert first["total"] == second["total"] == 2
    assert first["items"][0]["frequency"] == "weekly"
    assert second["items"][0]["frequency"] == "monthly"
    assert client.get(HISTORY, params={"offset": -1}).status_code == 422


@pytest.mark.parametrize("success", [True, False])
def test_retries_have_a_stable_key_and_a_limit(db, subscription, success, account, app_events):
    client, _ = account
    settings = config.portfolio_report_mail()
    with patch("app.services.mail.send", side_effect=[False, False, success]) as send:
        for minute in (0, 1, 5, 24, 25, 26):
            deliver_next(db, settings, DUE + timedelta(minutes=minute))
            if minute < 25:
                (item,) = client.get(HISTORY).json()["items"]
                assert item["status"] == "retrying"
                assert item["attempts"] == (1 if minute < 5 else 2)
                assert datetime.fromisoformat(item["next_retry_at"]) == subscription.next_attempt_at
                if minute == 24:
                    # Simulate a pending delivery marked read by the notification migration.
                    db.scalars(select(ReportDelivery)).one().is_read = True
                    db.flush()
    assert send.call_count == 3
    assert len({call.kwargs["idempotency_key"] for call in send.call_args_list}) == 1
    assert subscription.attempts == 0 and subscription.next_attempt_at == DUE + timedelta(days=7)
    assert subscription.last_sent_at == (DUE + timedelta(minutes=25) if success else None)
    (final,) = client.get(HISTORY).json()["items"]
    assert final["status"] == ("sent" if success else "failed")
    assert final["attempts"] == 3 and final["next_retry_at"] is None
    assert client.get("/notifications?category=reports").json()["unread"] == 1
    deliveries = app_events("mail_delivery")
    assert [entry["outcome"] for entry in deliveries] == ["retrying", "retrying", final["status"]]
    assert [entry["attempts"] for entry in deliveries] == [1, 2, 3]
    assert all(entry["job"] == "portfolio_report" for entry in deliveries)
    assert deliveries[-1]["level"] == ("INFO" if success else "ERROR")


@pytest.mark.parametrize("reason", ["expired", "inactive", "locked", "empty", "cancelled"])
def test_skip_expired_empty_and_ineligible_reports(db, account, subscription, reason, monkeypatch):
    client, user = account
    settings = config.portfolio_report_mail()
    now = DUE
    if reason == "expired":
        now += timedelta(days=30)
    elif reason == "inactive":
        user.is_active = False
    elif reason == "locked":
        monkeypatch.setattr("app.services.users.PASSWORD_LOCKED_EMAILS", [user.email])
    elif reason == "empty":
        db.execute(delete(CashTransfer))
    else:
        with patch("app.services.mail.send", return_value=False):
            deliver_next(db, settings, now)
        assert client.put(URL, json=WEEKLY | {"enabled": False}).status_code == 200
        now += timedelta(minutes=5)
    db.flush()
    with patch("app.services.mail.send") as send:
        deliver_next(db, settings, now)
    send.assert_not_called()
    delivery = db.scalars(select(ReportDelivery)).one()
    assert delivery.status == (reason if reason in ("empty", "expired") else "cancelled")
    assert delivery.next_retry_at is None
    assert delivery.attempts == (1 if reason == "cancelled" else 0)
    if reason in ("expired", "empty"):
        assert subscription.scheduled_for > now and subscription.last_sent_at is None
    else:
        assert db.scalar(select(ReportSubscription)) is None
