from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import User
from app.modules.notifications import service
from app.modules.notifications.schemas import (
    Category,
    MarkAllRead,
    NotificationPage,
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
    page: PageParams = Depends(page_params),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return service.inbox(db, user, category, unread_only, page.limit, page.offset)


@router.get("/unread", response_model=UnreadCount)
def count_unread(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return UnreadCount(unread=service.unread_count(db, user))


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
    service.mark_all_read(db, user, change.category, change.through)
