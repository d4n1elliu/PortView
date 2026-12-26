from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import User
from app.routes.dependencies import PageParams, page_params, require_permission
from app.schemas.income import IncomeAnalytics, IncomePage, PaymentInput, PaymentRead, VoidPayment
from app.services import income, income_analytics
from app.services.permissions import Permission

router = APIRouter(prefix="/income", tags=["income"])
operations = require_permission(Permission.IMPORT_TRADES)


@router.get("", response_model=IncomePage)
def payments(
    ticker: str | None = Query(None, max_length=12),
    year: int | None = Query(None, ge=1, le=9999),
    page: PageParams = Depends(page_params),
    db: Session = Depends(get_db),
):
    return income.list_income(db, ticker, year, page.limit, page.offset)


@router.get("/analytics", response_model=IncomeAnalytics)
def analytics(
    ticker: str | None = Query(None, max_length=12),
    year: int | None = Query(None, ge=2, le=9999),
    db: Session = Depends(get_db),
):
    return income_analytics.compare_income(db, ticker, year)


@router.post("", response_model=PaymentRead, status_code=201)
def record(data: PaymentInput, db: Session = Depends(get_db), user: User = Depends(operations)):
    return income.record_payment(db, data, user)


@router.post("/{payment_id}/void", status_code=204)
def cancel(
    payment_id: int,
    data: VoidPayment,
    db: Session = Depends(get_db),
    user: User = Depends(operations),
):
    income.void_payment(db, payment_id, data.reason, user)
