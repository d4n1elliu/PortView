from fastapi import APIRouter, Depends, Response
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import User
from app.modules.security_activity.schemas import ActivityFilter, SecurityActivityPage
from app.modules.security_activity.service import list_activity
from app.routes.dependencies import PageParams, get_current_user, page_params

router = APIRouter(prefix="/auth", tags=["auth"])


@router.get("/security-activity", response_model=SecurityActivityPage)
def read_activity(
    response: Response,
    category: ActivityFilter | None = None,
    page: PageParams = Depends(page_params),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """List only this account's security activity from the last 90 days."""
    response.headers["Cache-Control"] = "no-store"
    return list_activity(db, user, category, page.limit, page.offset)
