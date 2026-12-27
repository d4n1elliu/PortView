from datetime import UTC, datetime, timedelta
from uuid import UUID, uuid4

from sqlalchemy import ColumnElement, and_, delete, select, update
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
    db.flush()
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


def _active_elsewhere(session: UserSession, now: datetime) -> ColumnElement[bool]:
    return and_(
        UserSession.user_id == session.user_id,
        UserSession.id != session.id,
        UserSession.ended_at.is_(None),
        UserSession.expires_at > now,
    )


def other_sessions(db: Session, session: UserSession, now: datetime) -> list[UserSession]:
    statement = (
        select(UserSession)
        .where(_active_elsewhere(session, now))
        .order_by(UserSession.created_at.desc(), UserSession.reference)
    )
    return list(db.scalars(statement))


def lock_current_account(db: Session, session: UserSession) -> User | None:
    # Lock the account first, then recheck the session in case it ended while waiting.
    account = db.scalar(
        select(User)
        .where(User.id == session.user_id, User.is_active)
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    now = datetime.now(UTC)
    current = (
        select(UserSession.id)
        .where(
            UserSession.id == session.id,
            UserSession.user_id == session.user_id,
            UserSession.ended_at.is_(None),
            UserSession.expires_at > now,
        )
        .with_for_update()
    )
    return account if account is not None and db.scalar(current) is not None else None


def revoke_other_sessions(db: Session, session: UserSession, reference: UUID | None) -> int | None:
    """Return the count revoked, or None if the caller lost access while waiting."""
    if lock_current_account(db, session) is None:
        return None

    now = datetime.now(UTC)
    statement = update(UserSession).where(_active_elsewhere(session, now))
    if reference is not None:
        statement = statement.where(UserSession.reference == reference)
    result = db.execute(statement.values(ended_at=now))
    return result.rowcount


def end_session(db: Session, session: UserSession, now: datetime) -> None:
    session.ended_at = now
    db.commit()


def end_user_sessions(db: Session, user_id: int, now: datetime, keep_id: str | None = None) -> int:
    """Return the number of active sessions ended by the account change."""
    statement = update(UserSession).where(
        UserSession.user_id == user_id, UserSession.ended_at.is_(None), UserSession.expires_at > now
    )
    if keep_id is not None:
        statement = statement.where(UserSession.id != keep_id)
    return db.execute(statement.values(ended_at=now)).rowcount


def _delete_expired_sessions(db: Session, user: User, now: datetime) -> None:
    db.execute(
        delete(UserSession).where(UserSession.user_id == user.id, UserSession.expires_at <= now)
    )
