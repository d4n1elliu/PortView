import asyncio
import hashlib
import logging
import re
import secrets
from contextlib import suppress
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta

from sqlalchemy import delete
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.database import SessionLocal
from app.models import ActivityKind, AuthMethod, PendingRegistration, SecurityEvent, User
from app.modules.security_activity import repository
from app.modules.security_activity.schemas import ActivityFilter, SecurityActivityPage
from app.observability import log_event
from app.services import users

RETENTION = timedelta(days=90)
CLEANUP_INTERVAL = timedelta(days=1)


def list_activity(
    db: Session, user: User, category: ActivityFilter | None, limit: int, offset: int
) -> SecurityActivityPage:
    available = users.is_personal_account(user)
    rows, total = [], 0
    if available:
        rows, total = repository.history(
            db, user.id, datetime.now(UTC) - RETENTION, category, limit, offset
        )
    return SecurityActivityPage(
        available=available, items=rows, total=total, limit=limit, offset=offset
    )


def record(
    db: Session,
    user: User,
    kind: ActivityKind,
    client_label: str,
    *,
    method: AuthMethod | None = None,
    sessions_ended: int = 0,
) -> None:
    """The caller commits the event with its account change."""
    if not user.is_active or not users.is_personal_account(user):
        return
    if kind in (ActivityKind.PASSWORD_CHANGED, ActivityKind.PASSWORD_RESET):
        repository.forget_browsers(db, user.id)
    db.add(
        SecurityEvent(
            user_id=user.id,
            created_at=datetime.now(UTC),
            kind=kind,
            client_label=client_label,
            method=method,
            sessions_ended=sessions_ended,
        )
    )


@dataclass(frozen=True)
class Browser:
    marker: str = field(repr=False)
    unfamiliar: bool


def _digest(user: User, marker: str) -> bytes:
    return hashlib.sha256(f"{user.id}:{marker}".encode()).digest()


def record_sign_in(
    db: Session,
    user: User,
    now: datetime,
    client_label: str,
    method: AuthMethod,
    marker: str | None,
) -> Browser | None:
    if not users.is_personal_account(user):
        return None
    # Only recognise a marker from a completed sign-in to this account.
    known = (
        marker is not None
        and re.fullmatch(r"[A-Za-z0-9_-]{43}", marker) is not None
        and repository.recognises(db, user.id, _digest(user, marker), now - RETENTION)
    )
    if not known:
        marker = secrets.token_urlsafe(32)
    db.add(
        SecurityEvent(
            user_id=user.id,
            created_at=now,
            kind=ActivityKind.SIGNED_IN,
            client_label=client_label,
            method=method,
            new_browser=not known,
            browser_digest=_digest(user, marker),
        )
    )
    return Browser(marker=marker, unfamiliar=not known)


def purge() -> None:
    with SessionLocal.begin() as db:
        now = datetime.now(UTC)
        repository.purge_expired(db, now - RETENTION)
        db.execute(delete(PendingRegistration).where(PendingRegistration.expires_at <= now))


async def run_cleanup(stop: asyncio.Event) -> None:
    while not stop.is_set():
        try:
            await asyncio.to_thread(purge)
        except SQLAlchemyError as error:
            log_event("security_activity_cleanup_failed", level=logging.WARNING, error=error)
        with suppress(TimeoutError):
            await asyncio.wait_for(stop.wait(), timeout=CLEANUP_INTERVAL.total_seconds())
