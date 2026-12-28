from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import User
from app.modules.health_alerts import service
from app.modules.health_alerts.schemas import (
    AlertKind,
    AlertStatus,
    HealthAlertPage,
    HealthOverview,
    HealthPreferenceChange,
    HealthPreferences,
)
from app.routes.dependencies import PageParams, get_current_user, page_params


def _no_store(response: Response) -> None:
    response.headers["Cache-Control"] = "no-store"


router = APIRouter(
    prefix="/portfolio/health", tags=["portfolio"], dependencies=[Depends(_no_store)]
)


@router.get("", response_model=HealthOverview)
def read_portfolio_health(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return service.overview(db, user)


@router.get("/preferences", response_model=HealthPreferences)
def read_health_preferences(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return service.preferences(db, user)


@router.patch("/preferences", response_model=HealthPreferences)
def change_health_preferences(
    change: HealthPreferenceChange,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    settings = service.change_preferences(db, user, change)
    if settings is None:
        raise HTTPException(
            status.HTTP_403_FORBIDDEN,
            "These health alert settings are unavailable for this account.",
        )
    return settings


@router.get("/alerts", response_model=HealthAlertPage)
def read_health_alerts(
    status: AlertStatus | None = None,
    kind: AlertKind | None = None,
    page: PageParams = Depends(page_params),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return service.alert_history(db, user, status, page.limit, page.offset, kind)
