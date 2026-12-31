import asyncio
import logging
import smtplib
import ssl
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from datetime import UTC, datetime, timedelta
from email.message import EmailMessage

from sqlalchemy.orm import Session

from app.config import MailSettings
from app.database import SessionLocal
from app.observability import log_event

RETRY_DELAYS = (timedelta(minutes=5), timedelta(minutes=20))
MAX_AGE = timedelta(hours=24)


def seconds_until_alert_check(now: datetime) -> int:
    # The weekday price refresh starts at 08:23 UTC. Let Neon sleep between runs.
    minutes = 5 if now.weekday() < 5 and 8 <= now.hour < 10 else 60
    return (minutes - now.minute % minutes) * 60 - now.second


async def run_sender(
    job: str,
    deliver_next: Callable[[Session, MailSettings, datetime], float],
    settings: MailSettings,
    stop: asyncio.Event,
) -> None:
    def check_queue() -> float:
        with SessionLocal() as db:
            return deliver_next(db, settings, datetime.now(UTC))

    while not stop.is_set():
        try:
            delay = await asyncio.to_thread(check_queue)
        except Exception as error:  # noqa: BLE001 - Keep the sender alive after a failed poll.
            log_event("mail_queue_failed", level=logging.ERROR, error=error, job=job)
            delay = 300
        try:
            await asyncio.wait_for(stop.wait(), timeout=delay)
        except TimeoutError:
            pass


def log_delivery(job: str, outcome: str, attempts: int) -> None:
    level = logging.INFO
    if outcome == "retrying":
        level = logging.WARNING
    elif outcome in {"failed", "invalid", "expired"}:
        level = logging.ERROR
    log_event("mail_delivery", level=level, job=job, outcome=outcome, attempts=attempts)


@contextmanager
def smtp_connection(settings: MailSettings) -> Iterator[smtplib.SMTP]:
    context = ssl.create_default_context()
    if settings.port == 465:
        client = smtplib.SMTP_SSL(settings.host, settings.port, timeout=10, context=context)
    else:
        client = smtplib.SMTP(settings.host, settings.port, timeout=10)
    with client:
        if settings.port != 465:
            client.starttls(context=context)
        client.login(settings.username, settings.password)
        yield client


def send(
    settings: MailSettings,
    recipient: str,
    subject: str,
    text: str,
    *,
    html: str | None = None,
    idempotency_key: str | None = None,
    job: str = "password_reset",
) -> bool:
    accepted = False
    try:
        message = EmailMessage()
        message["From"] = settings.sender
        message["To"] = recipient
        message["Subject"] = subject
        if idempotency_key:
            message["Resend-Idempotency-Key"] = idempotency_key
        message.set_content(text)
        if html:
            message.add_alternative(html, subtype="html")
        with smtp_connection(settings) as client:
            client.send_message(message, to_addrs=[recipient])
            accepted = True
    except (OSError, ValueError) as error:
        # QUIT can fail after acceptance. SMTP errors can contain private details.
        if not accepted:
            log_event(
                "email_delivery_failed",
                level=logging.ERROR
                if job in {"password_reset", "registration"}
                else logging.WARNING,
                error=error,
                job=job,
            )
    return accepted


def notify_password_changed(settings: MailSettings, email: str) -> None:
    send(
        settings,
        email,
        "Your PortView password has changed",
        "Your PortView password has been reset and all sessions have ended.\n\n"
        "If you did not make this change, contact the site administrator immediately.",
    )
