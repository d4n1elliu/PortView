from fastapi import APIRouter, Depends, Response, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Security, User
from app.routes.dependencies import PageParams, get_current_user, get_security, page_params
from app.schemas.watchlist import AlertPage, ReadAlerts, WatchlistInput, WatchlistItem
from app.services.price_alerts import list_alerts, mark_read
from app.services.watchlist import remove_entry, save_entry, watchlist

router = APIRouter(prefix="/watchlist", tags=["watchlist"])


@router.get("", response_model=list[WatchlistItem])
def read_watchlist(
    response: Response, user: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    response.headers["Cache-Control"] = "no-store"
    return watchlist(db, user.id)


@router.get("/alerts", response_model=AlertPage)
def read_alerts(
    response: Response,
    unread_only: bool = False,
    page: PageParams = Depends(page_params),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    response.headers["Cache-Control"] = "no-store"
    return list_alerts(db, user.id, unread_only, page.limit, page.offset)


@router.post("/alerts/read", status_code=status.HTTP_204_NO_CONTENT)
def read_selected_alerts(
    data: ReadAlerts, user: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    mark_read(db, user.id, data.ids)


@router.put("/{ticker}", status_code=status.HTTP_204_NO_CONTENT)
def put_entry(
    data: WatchlistInput,
    security: Security = Depends(get_security),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    save_entry(db, user.id, security.id, data.target)


@router.delete("/{ticker}", status_code=status.HTTP_204_NO_CONTENT)
def delete_entry(
    security: Security = Depends(get_security),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    remove_entry(db, user.id, security.id)
