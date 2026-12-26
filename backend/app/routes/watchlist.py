from fastapi import APIRouter, Depends, Response, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Security, User
from app.routes.dependencies import get_current_user, get_security
from app.schemas.watchlist import WatchlistInput, WatchlistItem
from app.services.watchlist import remove_entry, save_entry, watchlist

router = APIRouter(prefix="/watchlist", tags=["watchlist"])


@router.get("", response_model=list[WatchlistItem])
def read_watchlist(
    response: Response, user: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    response.headers["Cache-Control"] = "no-store"
    return watchlist(db, user.id)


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
