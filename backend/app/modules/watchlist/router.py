from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Security, User
from app.modules.watchlist.alerts import (
    email_settings,
    list_alerts,
    mark_read,
    set_email_preference,
)
from app.modules.watchlist.schemas import (
    AlertEmailPreference,
    AlertEmailSettings,
    AlertPage,
    ReadAlerts,
    WatchlistInput,
    WatchlistItem,
)
from app.modules.watchlist.service import remove_entry, save_entry, watchlist
from app.routes.dependencies import PageParams, get_current_user, get_security, page_params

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
    ticker: str = Query(default="", max_length=12),
    page: PageParams = Depends(page_params),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    response.headers["Cache-Control"] = "no-store"
    return list_alerts(db, user.id, unread_only, page.limit, page.offset, ticker.strip())


@router.post("/alerts/read", status_code=status.HTTP_204_NO_CONTENT)
def read_selected_alerts(
    data: ReadAlerts, user: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    mark_read(db, user.id, data.ids)


@router.get("/alerts/email", response_model=AlertEmailSettings)
def read_email_preference(response: Response, user: User = Depends(get_current_user)):
    response.headers["Cache-Control"] = "no-store"
    return email_settings(user)


@router.put("/alerts/email", response_model=AlertEmailSettings)
def update_email_preference(
    data: AlertEmailPreference,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    settings = set_email_preference(db, user.id, data.enabled)
    if settings is None:
        raise HTTPException(
            status.HTTP_403_FORBIDDEN, "Price alert emails are unavailable for this account."
        )
    return settings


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
