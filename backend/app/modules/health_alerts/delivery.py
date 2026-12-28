from datetime import date, datetime
from decimal import Decimal
from html import escape
from uuid import UUID

from sqlalchemy.orm import Session

from app.config import MailSettings
from app.modules.health_alerts import repository, service
from app.portfolio_scope import portfolio_for
from app.services import mail, users
from app.services.market_time import market_today
from app.services.portfolio_health import portfolio_health


def _describe(details: dict) -> str:
    kind = details["kind"]
    if kind == "drawdown":
        decline = Decimal(details["decline_pct"])
        return f"Drawdown reached {decline:.2f}% against your {details['limit_pct']}% limit."
    currency = details["currency"]
    if kind == "cash_shortfall":
        return f"{currency} cash first fell below zero on {details['first_shortfall_on']}."
    name = details["ticker"] or f"{currency} cash"
    if kind == "missing_price":
        return f"{name} has no closing price for its {currency} valuation."
    if kind == "stale_price":
        return f"{name} has a stale closing price from {details['price_date']}."
    if kind == "oversold":
        return f"{name} sales exceeded the units held."
    if kind == "drift":
        drift = Decimal(details["drift_pp"])
        side = "above" if drift > 0 else "below"
        return f"{name} is {abs(drift):.2f} percentage points {side} its {details['target_pct']}% target."
    return f"{name} accounts for {details['weight_pct']}% of the {currency} portfolio, above the {details['limit_pct']}% limit."


def _send(
    settings: MailSettings, recipient: str, batch_id: UUID, checked_on: date, issues: list[dict]
) -> bool:
    count = len(issues)
    title = "1 new portfolio health alert" if count == 1 else f"{count} new portfolio health alerts"
    summary = f"Portfolio check on {checked_on:%d %b %Y}"
    lines = [_describe(issue) for issue in issues[:10]]
    if count > len(lines):
        lines.append(f"View {count - len(lines)} more in PortView.")
    history = f"{settings.origin}/portfolio/alerts"
    preferences = f"{settings.origin}/account#health-alerts"
    text = "\n".join(
        [
            f"PortView · {title}",
            "",
            summary,
            *(f"- {line}" for line in lines),
            "",
            "View health alerts",
            history,
            "",
            "Change email preferences",
            preferences,
        ]
    )
    items = "".join(f"<li>{escape(line)}</li>" for line in lines)
    html = f"""<div style="max-width:520px;margin:auto;font:16px/1.5 Arial,sans-serif;color:#0f172a">
      <div style="padding:16px 24px;background:#0f172a;color:#fff;font-size:20px"><b>PortView</b></div>
      <div style="padding:24px;border:1px solid #e2e8f0">
        <h1 style="font-size:22px;margin:0">{title}</h1>
        <p>{summary}</p><ul>{items}</ul>
        <a href="{escape(history)}" style="display:inline-block;background:#0f172a;color:#fff;padding:10px 16px;border-radius:6px;text-decoration:none">View health alerts</a>
        <p style="margin:24px 0 0;color:#475569;font-size:13px">You enabled health alerts in PortView.
          <a href="{escape(preferences)}">Change email preferences</a>
        </p>
      </div>
    </div>"""
    return mail.send(
        settings,
        recipient,
        f"PortView · {title}",
        text,
        html=html,
        idempotency_key=f"portview/health-alerts/{batch_id}",
        job="health_alert",
    )


def deliver_next(db: Session, settings: MailSettings, now: datetime) -> float:
    idle = mail.seconds_until_alert_check(now)
    batch = repository.lock_next_batch(db)
    if batch is None:
        return idle
    preferences, user, batch_id, due = batch
    if due > now:
        return min(idle, (due - now).total_seconds())

    rows = repository.pending_batch(db, user.id, batch_id)
    eligible = user.is_active and users.is_personal_account(user)
    fresh = {
        row.id
        for row in rows
        if eligible
        and now - row.created_at < mail.MAX_AGE
        and row.details["kind"] in preferences.email_kinds
    }
    # A correction or a change of limit can clear a queued issue before delivery.
    today = market_today()
    current = {}
    if fresh:
        with portfolio_for(db, user):
            assessment = portfolio_health(db, as_of=today)
        current = service.current_issues(assessment, preferences.drawdown_limit_pct)
    sending = []
    for row in rows:
        if row.id in fresh and row.alert_key in current:
            sending.append(row)
        else:
            service.cancel_pending(row)

    attempts = 0
    outcome = "cancelled"
    if sending:
        delivered = _send(
            settings,
            user.email,
            batch_id,
            today,
            [current[row.alert_key] for row in sending],
        )
        attempts = sending[0].attempts + 1
        retry = not delivered and attempts <= len(mail.RETRY_DELAYS)
        outcome = "sent" if delivered else "retrying" if retry else "failed"
        for row in sending:
            row.attempts = attempts
            row.email_status = "pending" if retry else outcome
            row.next_attempt_at = now + mail.RETRY_DELAYS[attempts - 1] if retry else None
    db.commit()
    mail.log_delivery("health_alert", outcome, attempts)
    return 1
