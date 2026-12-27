from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import SavedView, User
from app.modules.saved_views import repository, service
from app.modules.saved_views.schemas import (
    HoldingsView,
    SavedViewList,
    SavedViewRead,
    ViewInput,
    ViewUpdate,
)
from app.routes.dependencies import get_current_user
from app.services.market_time import market_today
from app.services.users import is_personal_account

router = APIRouter(prefix="/saved-views", tags=["saved views"])


def require_view(view: SavedView | None) -> SavedView:
    if view is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Saved view not found.")
    return view


def check_date(data: ViewInput) -> None:
    settings = data.settings
    if isinstance(settings, HoldingsView) and settings.as_of and settings.as_of > market_today():
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, "The date must not be in the future."
        )


def personal_user(user: User = Depends(get_current_user)) -> User:
    if not is_personal_account(user):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Saved views require a personal account.")
    return user


@router.get("", response_model=SavedViewList)
def list_views(
    response: Response, user: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    response.headers["Cache-Control"] = "no-store"
    return service.list_views(db, user)


@router.get("/{view_id}", response_model=SavedViewRead)
def read_view(
    view_id: UUID,
    response: Response,
    user: User = Depends(personal_user),
    db: Session = Depends(get_db),
):
    response.headers["Cache-Control"] = "no-store"
    return require_view(repository.find(db, user.id, view_id))


@router.post("", response_model=SavedViewRead, status_code=status.HTTP_201_CREATED)
def create_view(
    data: ViewInput, user: User = Depends(personal_user), db: Session = Depends(get_db)
):
    check_date(data)
    return service.save(db, user.id, data)


@router.put("/{view_id}", response_model=SavedViewRead)
def update_view(
    view_id: UUID,
    data: ViewUpdate,
    user: User = Depends(personal_user),
    db: Session = Depends(get_db),
):
    check_date(data)
    view = require_view(service.for_change(db, user.id, view_id, data.revision))
    return service.save(db, user.id, data, view)


@router.delete("/{view_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_view(
    view_id: UUID,
    revision: int = Query(ge=1),
    user: User = Depends(personal_user),
    db: Session = Depends(get_db),
):
    view = require_view(service.for_change(db, user.id, view_id, revision))
    db.delete(view)
    db.commit()
