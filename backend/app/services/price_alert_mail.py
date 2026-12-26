import asyncio
import logging
from datetime import UTC, datetime, timedelta
from decimal import ROUND_HALF_UP, Decimal
from html import escape

from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.config import MailSettings
from app.database import SessionLocal
from app.models import Price, PriceAlert, PriceAlertEmail, Security, User, WatchlistEntry
from app.services import mail, users
from app.services.market_time import market_today
from app.services.price_quality import price_status
from app.services.splits import active_splits, price_in_units

logger = logging.getLogger(__name__)
RETRY_DELAYS = (timedelta(minutes=5), timedelta(minutes=20))
MAX_AGE = timedelta(hours=24)


def _price(value: Decimal, currency: str) -> str:
    whole, fraction = f"{value:,.6f}".split(".")
    return f"{currency} {whole}.{fraction.rstrip('0').ljust(2, '0')}"


def _send(settings: MailSettings, recipient: str, alert: PriceAlert, ticker: str) -> bool:
    direction = "at or above" if alert.direction == "at_or_above" else "at or below"
    close = _price(alert.close, alert.currency)
    target = _price(alert.target_price, alert.currency)
    history = f"{settings.origin}/watchlist/alerts"
    account = f"{settings.origin}/account"
    title = f"{ticker} reached your price target"
    summary = f"{ticker} closed at {close} on {alert.price_date:%d %b %Y}."
    condition = f"Your target was {direction} {target}."
    text = (
        f"PortView · {title}\n\n{summary} {condition}\n\n"
        f"View price alerts\n{history}\n\n"
        f"You enabled watchlist emails in PortView. Change your preferences at {account}"
    )
    html = f"""<div style="max-width:520px;margin:auto;font:16px/1.5 Arial,sans-serif;color:#0f172a">
      <div style="padding:16px 24px;background:#0f172a;color:#fff;font-size:20px"><b>PortView</b></div>
      <div style="padding:24px;border:1px solid #e2e8f0">
        <h1 style="font-size:22px;margin:0">{escape(title)}</h1>
        <p>{escape(summary)}<br>{escape(condition)}</p>
        <a href="{escape(history)}" style="display:inline-block;background:#0f172a;color:#fff;padding:10px 16px;border-radius:6px;text-decoration:none">View price alerts</a>
        <p style="margin:24px 0 0;color:#475569;font-size:13px">You enabled watchlist emails in PortView.
          <a href="{escape(account)}">Change email preferences</a>
        </p>
      </div>
    </div>"""
    return mail.send(
        settings,
        recipient,
        f"PortView · {title}",
        text,
        html=html,
        idempotency_key=f"portview/price-alert/{alert.id}",
    )


def _eligible(db: Session, alert: PriceAlert, user: User) -> bool:
    today = market_today()
    if not user.is_active or not user.price_alert_emails or users.password_is_locked(user):
        return False
    if price_status(alert.price_date, today) != "current":
        return False
    entry = db.get(WatchlistEntry, (user.id, alert.security_id))
    if not entry or entry.target_price != alert.target_price or entry.direction != alert.direction:
        return False
    splits = active_splits(db, {alert.security_id})
    if entry.split_ids != [split.id for split in splits]:
        return False
    price = db.scalar(
        select(Price).where(
            Price.security_id == alert.security_id, Price.price_date == alert.price_date
        )
    )
    if price is None:
        return False
    close = price_in_units(price, today, splits).quantize(
        Decimal("0.000001"), rounding=ROUND_HALF_UP
    )
    return close == alert.close


def _idle_seconds(now: datetime) -> int:
    # The weekday refresh starts at 08:23 UTC. Let Neon sleep between runs.
    minutes = 5 if now.weekday() < 5 and 8 <= now.hour < 10 else 60
    return (minutes - now.minute % minutes) * 60 - now.second


def deliver_next(db: Session, settings: MailSettings, now: datetime) -> float:
    """Process one delivery and return the delay until the next check."""
    query = (
        select(PriceAlertEmail, PriceAlert, User, Security.ticker)
        .select_from(PriceAlertEmail)
        .join(PriceAlertEmail.alert)
        .join(User, User.id == PriceAlert.user_id)
        .join(Security, Security.id == PriceAlert.security_id)
        .where(PriceAlertEmail.status == "pending")
        .order_by(PriceAlertEmail.next_attempt_at, PriceAlertEmail.alert_id)
        .limit(1)
        .with_for_update(of=PriceAlertEmail, skip_locked=True)
        .execution_options(populate_existing=True)
    )
    row = db.execute(query).one_or_none()
    if row is None:
        return _idle_seconds(now)
    delivery, alert, user, ticker = row
    if delivery.next_attempt_at > now:
        return min(_idle_seconds(now), (delivery.next_attempt_at - now).total_seconds())

    if now - delivery.created_at >= MAX_AGE or not _eligible(db, alert, user):
        delivery.status = "cancelled"
    else:
        delivery.attempts += 1
        if _send(settings, user.email, alert, ticker):
            delivery.status = "sent"
            delivery.sent_at = now
        elif delivery.attempts <= len(RETRY_DELAYS):
            delivery.next_attempt_at = now + RETRY_DELAYS[delivery.attempts - 1]
        else:
            delivery.status = "failed"
            logger.error("Price alert email retry limit reached")
    db.commit()
    return 1


def _check_queue(settings: MailSettings) -> float:
    with SessionLocal() as db:
        return deliver_next(db, settings, datetime.now(UTC))


async def run_sender(settings: MailSettings, stop: asyncio.Event) -> None:
    while not stop.is_set():
        try:
            delay = await asyncio.to_thread(_check_queue, settings)
        except (SQLAlchemyError, OSError, ArithmeticError, ValueError) as error:
            logger.error("Price alert email check failed (%s)", type(error).__name__)
            delay = 300
        try:
            await asyncio.wait_for(stop.wait(), timeout=delay)
        except TimeoutError:
            pass
