from datetime import date

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.database import get_db
from app.domain.permissions import Permission
from app.models import User
from app.modules.cash import service
from app.modules.cash.schemas import (
    CashBalance,
    CashPage,
    TransferInput,
    TransferRead,
    VoidTransfer,
)
from app.routes.dependencies import PageParams, page_params, require_permission
from app.services.market_time import market_today

router = APIRouter(prefix="/cash", tags=["cash"])
operations = require_permission(Permission.IMPORT_TRADES)


@router.get("", response_model=CashPage)
def activity(
    as_of: date | None = None,
    currency: str | None = Query(None, pattern="^[A-Z]{3}$"),
    transfers_only: bool = False,
    page: PageParams = Depends(page_params),
    db: Session = Depends(get_db),
):
    return service.list_cash(db, as_of, currency, transfers_only, page.limit, page.offset)


@router.get("/balances", response_model=list[CashBalance])
def balances(db: Session = Depends(get_db)):
    _, totals = service.cash_history(db, market_today())
    return totals


@router.post("", response_model=TransferRead, status_code=201)
def record(data: TransferInput, db: Session = Depends(get_db), user: User = Depends(operations)):
    return service.record_transfer(db, data, user)


@router.post("/{transfer_id}/void", status_code=204)
def cancel(
    transfer_id: int,
    data: VoidTransfer,
    db: Session = Depends(get_db),
    user: User = Depends(operations),
):
    service.void_transfer(db, transfer_id, data.reason, user)
