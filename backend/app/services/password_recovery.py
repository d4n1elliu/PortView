import hashlib
import logging
import secrets
from datetime import UTC, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.config import MailSettings
from app.database import SessionLocal
from app.models import ActivityKind, User
from app.modules.security_activity import service as activity
from app.observability import log_event
from app.services import mail, users

LINK_MINUTES = 30
LIFETIME = timedelta(minutes=LINK_MINUTES)
RESEND_DELAY = timedelta(minutes=2)


def _digest(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def issue_link(db: Session, email: str, now: datetime) -> tuple[str, str] | None:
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
    # Defer the account lookup until after the public response.
    try:
        with SessionLocal() as db:
            link = issue_link(db, email, datetime.now(UTC))
    except SQLAlchemyError as error:
        log_event("password_reset_failed", level=logging.ERROR, error=error)
        return
    if link is None:
        return
    recipient, token = link
    # A URL fragment keeps the token out of HTTP logs.
    url = f"{settings.origin}/reset-password#token={token}"
    mail.send(
        settings,
        recipient,
        "Reset your PortView password",
        f"Use this link to choose a new PortView password within {LINK_MINUTES} minutes.\n\n"
        f"{url}\n\n"
        "The link works once. If you did not request a reset, you can ignore this email.",
    )


def reset_password(
    db: Session, token: str, password: str, *, client_label: str = "Unknown browser"
) -> str | None:
    # Lock until commit so concurrent requests cannot reuse the link.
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
    ended = users.set_password(db, user, password)
    activity.record(db, user, ActivityKind.PASSWORD_RESET, client_label, sessions_ended=ended)
    db.commit()
    return user.email
