import asyncio
import logging
import smtplib
import ssl
from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from email.message import EmailMessage

from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.config import MailSettings
from app.database import SessionLocal

logger = logging.getLogger(__name__)
RETRY_DELAYS = (timedelta(minutes=5), timedelta(minutes=20))
MAX_AGE = timedelta(hours=24)


async def run_sender(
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
        except (SQLAlchemyError, OSError, ArithmeticError, ValueError) as error:
            logger.error(
                "Email check failed for %s (%s)", deliver_next.__module__, type(error).__name__
            )
            delay = 300
        try:
            await asyncio.wait_for(stop.wait(), timeout=delay)
        except TimeoutError:
            pass


def send(
    settings: MailSettings,
    recipient: str,
    subject: str,
    text: str,
    *,
    html: str | None = None,
    idempotency_key: str | None = None,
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
        context = ssl.create_default_context()
        if settings.port == 465:
            client = smtplib.SMTP_SSL(settings.host, settings.port, timeout=10, context=context)
        else:
            client = smtplib.SMTP(settings.host, settings.port, timeout=10)
        with client:
            if settings.port != 465:
                client.starttls(context=context)
            client.login(settings.username, settings.password)
            client.send_message(message, to_addrs=[recipient])
            accepted = True
    except (OSError, ValueError) as error:
        # QUIT can fail after acceptance. SMTP errors can contain private details.
        if not accepted:
            logger.error("Email delivery failed (%s)", type(error).__name__)
    return accepted


def notify_password_changed(settings: MailSettings, email: str) -> None:
    send(
        settings,
        email,
        "Your PortView password has changed",
        "Your PortView password has been reset and all sessions have ended.\n\n"
        "If you did not make this change, contact the site administrator immediately.",
    )
