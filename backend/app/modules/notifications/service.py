from datetime import UTC, datetime

from sqlalchemy.orm import Session

from app.models import User
from app.modules.notifications import repository
from app.modules.notifications.schemas import Category, NotificationPage
from app.modules.security_activity.service import RETENTION
from app.services.users import is_personal_account


def _feeds(user: User, now: datetime, category: Category | None = None):
    return repository.sources(user.id, is_personal_account(user), now - RETENTION, category)


def inbox(
    db: Session, user: User, category: Category | None, unread_only: bool, limit: int, offset: int
) -> NotificationPage:
    now = datetime.now(UTC)
    feeds = _feeds(user, now, category)
    total, unread = repository.counts(db, feeds)
    if unread_only:
        total = unread
    items = repository.page(db, feeds, unread_only, limit, offset) if offset < total else []
    return NotificationPage(
        items=items, total=total, unread=unread, as_of=now, limit=limit, offset=offset
    )


def unread_count(db: Session, user: User) -> int:
    _, unread = repository.counts(db, _feeds(user, datetime.now(UTC)))
    return unread


def set_read(db: Session, user: User, identifier: str, is_read: bool) -> bool:
    for source in _feeds(user, datetime.now(UTC)):
        if identifier.startswith(source.category + ":"):
            found = repository.set_read(db, source, identifier, is_read)
            db.commit()
            return found
    return False


def mark_all_read(db: Session, user: User, category: Category | None, through: datetime) -> None:
    now = datetime.now(UTC)
    repository.mark_all_read(db, _feeds(user, now, category), min(now, through))
    db.commit()
