from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.database import get_db
from app.domain.permissions import Permission
from app.models import Security, User
from app.routes.dependencies import get_security, require_permission
from app.schemas.common import FRACTION_PLACES, round_optional
from app.schemas.ledger import Change
from app.schemas.security import (
    CatalogueEntry,
    EditSecurity,
    NewSecurity,
    PriceRead,
    SecurityHistory,
    SecurityRead,
)
from app.services import catalogue as catalogue_service
from app.services import prices as prices_service
from app.services import securities as securities_service
from app.services.market_time import market_today
from app.services.trades import trade_markers

router = APIRouter(prefix="/securities", tags=["securities"])
operations = require_permission(Permission.MANAGE_SECURITIES)


@router.get("", response_model=list[SecurityRead])
def list_securities(db: Session = Depends(get_db)):
    """List active securities, ordered by ticker."""
    return securities_service.list_securities(db)


@router.get("/catalogue", response_model=list[CatalogueEntry])
def catalogue(db: Session = Depends(get_db)):
    return catalogue_service.catalogue(db)


@router.post("", response_model=SecurityRead, status_code=201)
def add(data: NewSecurity, db: Session = Depends(get_db), user: User = Depends(operations)):
    return catalogue_service.add_security(db, data, user)


@router.post("/{ticker}/edit", response_model=SecurityRead)
def edit(
    ticker: str, data: EditSecurity, db: Session = Depends(get_db), user: User = Depends(operations)
):
    return catalogue_service.edit_security(db, ticker, data, user)


@router.post("/{ticker}/archive", response_model=SecurityRead)
def archive(
    ticker: str, data: Change, db: Session = Depends(get_db), user: User = Depends(operations)
):
    return catalogue_service.set_archived(db, ticker, data, user, archived=True)


@router.post("/{ticker}/restore", response_model=SecurityRead)
def restore(
    ticker: str, data: Change, db: Session = Depends(get_db), user: User = Depends(operations)
):
    return catalogue_service.set_archived(db, ticker, data, user, archived=False)


@router.get("/{ticker}/prices", response_model=list[PriceRead])
def list_security_prices(security: Security = Depends(get_security), db: Session = Depends(get_db)):
    """List the closing prices of one security, oldest first."""
    prices = prices_service.list_prices_of_security(db, security.id)
    return [PriceRead.from_price(price) for price in prices]


@router.get("/{ticker}/history")
def security_history(
    security: Security = Depends(get_security), db: Session = Depends(get_db)
) -> SecurityHistory:
    """Split-adjusted closes and daily buy and sell events through the market date."""
    today = market_today()
    prices, quote = prices_service.price_history(db, security.id, today)
    return SecurityHistory(
        prices=[PriceRead.from_price(price) for price in prices],
        events=trade_markers(db, security.id, today),
        price_status=quote.status,
        previous_price_date=quote.previous_price_date,
        day_change=round_optional(quote.day_change, FRACTION_PLACES),
    )
