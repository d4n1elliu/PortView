"""Issue and consume short-lived, single-use password reset links."""

import hashlib
import logging
import secrets
from datetime import UTC, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.config import MailSettings
from app.database import SessionLocal
from app.models import User
from app.services import recovery_mail, users

logger = logging.getLogger(__name__)
LINK_MINUTES = 30
LIFETIME = timedelta(minutes=LINK_MINUTES)
RESEND_DELAY = timedelta(minutes=2)


def _digest(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def issue_link(db: Session, email: str, now: datetime) -> tuple[str, str] | None:
    """Store only a digest and return the registered address and the secret for delivery."""
    user = users.find_by_email(db, email, for_update=True)
    if user is None or not user.is_active or users.password_is_locked(user):
        return None
    if user.reset_expires_at and now < user.reset_expires_at - LIFETIME + RESEND_DELAY:
        return None

    token = secrets.token_urlsafe(32)
    user.reset_token_hash = _digest(token)
    user.reset_expires_at = now + LIFETIME
    db.commit()
    return user.email, token


def send_link(settings: MailSettings, email: str) -> None:
    """Look up the account after the public response, using a separate transaction."""
    try:
        with SessionLocal() as db:
            link = issue_link(db, email, datetime.now(UTC))
    except SQLAlchemyError as error:
        logger.error("Could not prepare password reset (%s)", type(error).__name__)
        return
    if link is None:
        return
    recipient, token = link
    # Fragments stay in the browser, out of HTTP access logs and referrer headers.
    url = f"{settings.origin}/reset-password#token={token}"
    recovery_mail.send(
        settings,
        recipient,
        "Reset your PortView password",
        f"Use this link to choose a new PortView password within {LINK_MINUTES} minutes.\n\n"
        f"{url}\n\n"
        "The link works once. If you did not request a reset, you can ignore this email.",
    )


def reset_password(db: Session, token: str, password: str) -> str | None:
    """Lock the matching row until the password, token and sessions are updated."""
    user = db.scalar(
        select(User)
        .where(User.reset_token_hash == _digest(token))
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    if (
        user is None
        or not user.is_active
        or users.password_is_locked(user)
        or user.reset_expires_at is None
        or user.reset_expires_at <= datetime.now(UTC)
    ):
        return None
    users.set_password(db, user, password)
    return user.email
