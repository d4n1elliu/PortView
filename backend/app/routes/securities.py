from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Security, User
from app.routes.dependencies import get_security, require_permission
from app.schemas.ledger import Change
from app.schemas.security import CatalogueEntry, EditSecurity, NewSecurity, PriceRead, SecurityRead
from app.services import catalogue as catalogue_service
from app.services import prices as prices_service
from app.services import securities as securities_service
from app.services.permissions import Permission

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
