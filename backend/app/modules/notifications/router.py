from fastapi import APIRouter, Depends, HTTPException, Response, status
from pydantic import AwareDatetime
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import User
from app.modules.notifications import service
from app.modules.notifications.schemas import (
    Category,
    MarkAllRead,
    NotificationPage,
    NotificationPreferenceChange,
    NotificationPreferences,
    ReadChange,
    UnreadCount,
)
from app.routes.dependencies import PageParams, get_current_user, page_params


def _no_store(response: Response) -> None:
    response.headers["Cache-Control"] = "no-store"


router = APIRouter(
    prefix="/notifications", tags=["notifications"], dependencies=[Depends(_no_store)]
)


@router.get("", response_model=NotificationPage)
def list_notifications(
    category: Category | None = None,
    unread_only: bool = False,
    bell_only: bool = False,
    since: AwareDatetime | None = None,
    page: PageParams = Depends(page_params),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return service.inbox(
        db, user, category, unread_only, page.limit, page.offset, bell_only=bell_only, since=since
    )


@router.get("/unread", response_model=UnreadCount)
def count_unread(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return service.unread_count(db, user)


@router.get("/preferences", response_model=NotificationPreferences)
def read_preferences(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return service.preferences(db, user)


@router.patch("/preferences", response_model=NotificationPreferences)
def change_preferences(
    change: NotificationPreferenceChange,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    settings = service.change_preferences(db, user, change)
    if settings is None:
        raise HTTPException(
            status.HTTP_403_FORBIDDEN,
            "Bell preferences are unavailable for this account.",
        )
    return settings


@router.patch("/{notification_id}", status_code=status.HTTP_204_NO_CONTENT)
def set_read_status(
    notification_id: str,
    change: ReadChange,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not service.set_read(db, user, notification_id, change.is_read):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Notification not found.")


@router.post("/read-all", status_code=status.HTTP_204_NO_CONTENT)
def mark_all_read(
    change: MarkAllRead,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    service.mark_all_read(db, user, change.category, change.through, change.since)
