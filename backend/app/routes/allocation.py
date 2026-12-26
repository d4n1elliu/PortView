from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import User
from app.models.security import DEFAULT_CURRENCY
from app.routes.dependencies import require_permission
from app.schemas.allocation import AllocationReport, PlanInput
from app.services.allocation import allocation
from app.services.permissions import Permission

router = APIRouter(prefix="/allocation", tags=["allocation"])


manage_targets = require_permission(Permission.MANAGE_TARGETS)


@router.get("", response_model=AllocationReport)
def read_allocation(
    currency: str = Query(DEFAULT_CURRENCY, pattern="^[A-Z]{3}$"), db: Session = Depends(get_db)
):
    return allocation(db, currency)


@router.post("/preview", response_model=AllocationReport)
def preview(plan: PlanInput, db: Session = Depends(get_db)):
    return allocation(db, plan.currency, plan)


@router.post("", response_model=AllocationReport, status_code=201)
def save_targets(
    plan: PlanInput, db: Session = Depends(get_db), user: User = Depends(manage_targets)
):
    return allocation(db, plan.currency, plan, save_as=user)
