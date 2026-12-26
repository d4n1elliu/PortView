from datetime import date

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.database import get_db
from app.routes.dependencies import PageParams, page_params
from app.schemas.cash import CashBalance, CashPage
from app.services import cash
from app.services.market_time import market_today

router = APIRouter(prefix="/cash", tags=["cash"])


@router.get("", response_model=CashPage)
def activity(
    as_of: date | None = None,
    currency: str | None = Query(None, pattern="^[A-Z]{3}$"),
    transfers_only: bool = False,
    page: PageParams = Depends(page_params),
    db: Session = Depends(get_db),
):
    return cash.list_cash(db, as_of, currency, transfers_only, page.limit, page.offset)


@router.get("/balances", response_model=list[CashBalance])
def balances(db: Session = Depends(get_db)):
    _, totals = cash.cash_history(db, market_today())
    return totals
