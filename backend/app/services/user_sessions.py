from datetime import datetime, timedelta
from uuid import uuid4

from sqlalchemy import delete, select, update
from sqlalchemy.orm import Session, joinedload

from app.config import SESSION_MINUTES
from app.models import User, UserSession


def start_session(db: Session, user: User, now: datetime, *, user_agent: str = "") -> UserSession:
    _delete_expired_sessions(db, user, now)
    session = UserSession(
        id=str(uuid4()),
        user=user,
        client_label=describe_client(user_agent),
        created_at=now,
        expires_at=now + timedelta(minutes=SESSION_MINUTES),
    )
    db.add(session)
    db.commit()
    return session


def describe_client(user_agent: str) -> str:
    # Match specific browsers first. Several also advertise Chrome and Safari.
    agent = user_agent[:512].lower()
    if any(token in agent for token in ("edg/", "edga/", "edgios/", "edge/")):
        browser = "Edge"
    elif "opr/" in agent:
        browser = "Opera"
    elif "firefox/" in agent or "fxios/" in agent:
        browser = "Firefox"
    elif "chrome/" in agent or "crios/" in agent:
        browser = "Chrome"
    elif "safari/" in agent and "version/" in agent:
        browser = "Safari"
    else:
        browser = "Unknown browser"

    for marker, platform in (
        ("android", "Android"),
        ("iphone", "iOS"),
        ("ipad", "iPadOS"),
        ("windows", "Windows"),
        ("cros ", "ChromeOS"),
        ("macintosh", "macOS"),
        ("linux", "Linux"),
    ):
        if marker in agent:
            return f"{browser} on {platform}"
    return browser


def find_active_session(db: Session, session_id: str, now: datetime) -> UserSession | None:
    statement = (
        select(UserSession)
        .options(joinedload(UserSession.user))
        .where(UserSession.id == session_id)
    )
    session = db.scalar(statement)
    return session if session is not None and session.is_active(now) else None


def end_session(db: Session, session: UserSession, now: datetime) -> None:
    session.ended_at = now
    db.commit()


def end_user_sessions(db: Session, user_id: int, now: datetime, keep_id: str | None = None) -> None:
    """The caller commits revocation with the password change."""
    statement = update(UserSession).where(
        UserSession.user_id == user_id, UserSession.ended_at.is_(None)
    )
    if keep_id is not None:
        statement = statement.where(UserSession.id != keep_id)
    db.execute(statement.values(ended_at=now))


def _delete_expired_sessions(db: Session, user: User, now: datetime) -> None:
    db.execute(
        delete(UserSession).where(UserSession.user_id == user.id, UserSession.expires_at <= now)
    )
