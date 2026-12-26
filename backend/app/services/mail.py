import logging
import smtplib
import ssl
from email.message import EmailMessage

from app.config import MailSettings

logger = logging.getLogger(__name__)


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
