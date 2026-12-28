from datetime import UTC, datetime, timedelta

from sqlalchemy.orm import Session

from app.models import User
from app.modules.notifications import repository
from app.modules.notifications.schemas import (
    Category,
    NotificationPage,
    NotificationPreferenceChange,
    NotificationPreferences,
    UnreadCount,
)
from app.modules.security_activity.service import RETENTION
from app.services.users import is_personal_account

PAUSES = {f"pause_{hours}h": timedelta(hours=hours) for hours in (1, 8, 24)}


def preferences(db: Session, user: User) -> NotificationPreferences:
    personal = is_personal_account(user)
    return NotificationPreferences(
        can_manage=personal,
        muted=repository.active_mutes(db, user.id, datetime.now(UTC)) if personal else [],
    )


def change_preferences(
    db: Session, user: User, change: NotificationPreferenceChange
) -> NotificationPreferences | None:
    if not is_personal_account(user):
        return None
    now = datetime.now(UTC)
    for category, action in sorted(change.changes.items()):
        if action == "resume":
            repository.resume(db, user.id, category)
        else:
            until = None if action == "mute" else now + PAUSES[action]
            repository.mute(db, user.id, category, until)
    db.commit()
    return preferences(db, user)


def _feeds(
    user: User, now: datetime, category: Category | None = None, since: datetime | None = None
):
    return repository.sources(user.id, is_personal_account(user), now - RETENTION, category, since)


def inbox(
    db: Session,
    user: User,
    category: Category | None,
    unread_only: bool,
    limit: int,
    offset: int,
    *,
    bell_only: bool = False,
    since: datetime | None = None,
) -> NotificationPage:
    now = datetime.now(UTC)
    feeds = _feeds(user, now, category, since)
    if bell_only and is_personal_account(user):
        muted = {row["category"] for row in repository.active_mutes(db, user.id, now)}
        feeds = [source for source in feeds if source.category not in muted]
    total, unread = repository.counts(db, feeds)
    if unread_only:
        total = unread
    items = repository.page(db, feeds, unread_only, limit, offset) if offset < total else []
    return NotificationPage(
        items=items, total=total, unread=unread, as_of=now, limit=limit, offset=offset
    )


def unread_count(db: Session, user: User) -> UnreadCount:
    now = datetime.now(UTC)
    feeds = _feeds(user, now)
    if not is_personal_account(user):
        _, unread = repository.counts(db, feeds)
        return UnreadCount(unread=unread, bell_unread=unread, muted_categories=[])
    rows = repository.bell_counts(db, feeds, user.id, now)
    return UnreadCount(
        unread=sum(row.unread for row in rows),
        bell_unread=sum(row.unread for row in rows if not row.muted),
        muted_categories=[row.category for row in rows if row.muted],
    )


def set_read(db: Session, user: User, identifier: str, is_read: bool) -> bool:
    for source in _feeds(user, datetime.now(UTC)):
        if identifier.startswith(source.category + ":"):
            found = repository.set_read(db, source, identifier, is_read)
            db.commit()
            return found
    return False


def mark_all_read(
    db: Session, user: User, category: Category | None, through: datetime, since: datetime | None
) -> None:
    now = datetime.now(UTC)
    repository.mark_all_read(db, _feeds(user, now, category, since), min(now, through))
    db.commit()
