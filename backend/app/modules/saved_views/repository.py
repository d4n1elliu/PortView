from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import SavedView, User


def lock_owner(db: Session, user_id: int) -> None:
    # Serialise writes before checking names and the per-account limit.
    db.execute(select(User.id).where(User.id == user_id).with_for_update()).scalar_one()


def for_user(db: Session, user_id: int) -> list[SavedView]:
    query = select(SavedView).where(SavedView.user_id == user_id).order_by(SavedView.name_key)
    return list(db.scalars(query))


def find(db: Session, user_id: int, view_id: UUID) -> SavedView | None:
    query = select(SavedView).where(SavedView.user_id == user_id, SavedView.id == view_id)
    return db.scalar(query.execution_options(populate_existing=True))
