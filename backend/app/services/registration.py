import logging
import secrets
from datetime import UTC, datetime, timedelta
from hashlib import sha256

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.config import MailSettings
from app.database import SessionLocal
from app.models import PendingRegistration, Role, User
from app.observability import log_event
from app.services import mail, users
from app.services.passwords import hash_password

LINK_MINUTES = 30
LIFETIME = timedelta(minutes=LINK_MINUTES)
RESEND_DELAY = timedelta(minutes=2)


def issue_link(db: Session, email: str, now: datetime) -> str | None:
    if users.reserved_email(email) or users.find_by_email(db, email) is not None:
        return None
    token = secrets.token_urlsafe(32)
    request = insert(PendingRegistration).values(
        email=email, token_hash=sha256(token.encode()).hexdigest(), expires_at=now + LIFETIME
    )
    accepted = db.scalar(
        request.on_conflict_do_update(
            index_elements=[PendingRegistration.email],
            set_={
                "token_hash": request.excluded.token_hash,
                "expires_at": request.excluded.expires_at,
            },
            where=PendingRegistration.expires_at <= now + LIFETIME - RESEND_DELAY,
        ).returning(PendingRegistration.email)
    )
    db.commit()
    return token if accepted else None


def send_link(settings: MailSettings, email: str) -> None:
    try:
        with SessionLocal() as db:
            token = issue_link(db, email, datetime.now(UTC))
    except SQLAlchemyError as error:
        log_event("registration_failed", level=logging.ERROR, error=error)
        return
    if token is None:
        return
    url = f"{settings.origin}/create-account#token={token}"
    mail.send(
        settings,
        email,
        "Verify your email to create a PortView account",
        f"Use this link within {LINK_MINUTES} minutes to choose your name and password.\n\n"
        f"{url}\n\n"
        "The link works once. If you did not request an account, you can ignore this email.",
        job="registration",
    )


def complete(db: Session, token: str, name: str, password: str) -> bool:
    pending = db.scalar(
        select(PendingRegistration)
        .where(PendingRegistration.token_hash == sha256(token.encode()).hexdigest())
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    if (
        pending is None
        or pending.expires_at <= datetime.now(UTC)
        or users.reserved_email(pending.email)
    ):
        return False
    user_id = db.scalar(
        insert(User)
        .values(
            email=pending.email,
            name=name,
            password_hash=hash_password(password),
            role=Role.PERSONAL,
        )
        .on_conflict_do_nothing(index_elements=[User.email])
        .returning(User.id)
    )
    db.delete(pending)
    db.commit()
    return user_id is not None
