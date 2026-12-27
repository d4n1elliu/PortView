from uuid import UUID

from sqlalchemy.orm import Session

from app.models import SavedView, User
from app.modules.saved_views import repository
from app.modules.saved_views.schemas import SavedViewList, ViewInput
from app.services.users import is_personal_account

VIEW_LIMIT = 20


class ViewConflict(Exception):
    pass


def list_views(db: Session, user: User) -> SavedViewList:
    personal = is_personal_account(user)
    return SavedViewList(
        can_manage=personal,
        limit=VIEW_LIMIT,
        items=repository.for_user(db, user.id) if personal else [],
    )


def for_change(db: Session, user_id: int, view_id: UUID, revision: int) -> SavedView | None:
    repository.lock_owner(db, user_id)
    view = repository.find(db, user_id, view_id)
    if view and view.revision != revision:
        raise ViewConflict("This view has changed. Reopen it before saving or deleting it.")
    return view


def save(db: Session, user_id: int, data: ViewInput, view: SavedView | None = None) -> SavedView:
    if view is None:
        repository.lock_owner(db, user_id)
    views = repository.for_user(db, user_id)
    key = data.name.casefold()
    if any(other.name_key == key and other is not view for other in views):
        raise ViewConflict("You already have a view with this name. Choose a different name.")
    if view is None:
        if len(views) >= VIEW_LIMIT:
            raise ViewConflict(f"You have {VIEW_LIMIT} saved views. Delete one to save another.")
        view = SavedView(user_id=user_id)
        db.add(view)
    else:
        if view.settings["page"] != data.settings.page:
            raise ViewConflict("A saved view cannot move to another page.")
        view.revision += 1
    view.name = data.name
    view.name_key = key
    view.settings = data.settings.model_dump(mode="json")
    db.commit()
    return view
