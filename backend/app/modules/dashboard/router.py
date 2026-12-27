from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import User, UserSession
from app.modules.dashboard import service
from app.modules.dashboard.schemas import DashboardLayoutRead, DashboardLayoutUpdate
from app.routes.dependencies import get_current_session, get_current_user
from app.services.users import is_personal_account


def no_store(response: Response) -> None:
    response.headers["Cache-Control"] = "no-store"


router = APIRouter(prefix="/dashboard", tags=["dashboard"], dependencies=[Depends(no_store)])


@router.get("/layout", response_model=DashboardLayoutRead)
def get_layout(session: UserSession = Depends(get_current_session), db: Session = Depends(get_db)):
    return service.read_layout(db, session)


@router.post("/welcome/dismiss", status_code=status.HTTP_204_NO_CONTENT)
def dismiss_welcome(
    session: UserSession = Depends(get_current_session), db: Session = Depends(get_db)
) -> None:
    service.dismiss_welcome(db, session)


@router.put("/layout", response_model=DashboardLayoutRead)
def save_layout(
    change: DashboardLayoutUpdate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not is_personal_account(user):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "This feature requires a personal account.")
    try:
        return service.update_layout(db, user, change)
    except service.LayoutConflict as error:
        raise HTTPException(status.HTTP_409_CONFLICT, str(error)) from error
