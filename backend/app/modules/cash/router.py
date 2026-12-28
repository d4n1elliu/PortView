from typing import Annotated

from fastapi import APIRouter, Depends, Form, Query, Response
from sqlalchemy.orm import Session

from app.database import get_db
from app.domain.permissions import Permission
from app.models import User
from app.models.import_batch import ImportKind
from app.modules.cash import imports, repository, service
from app.modules.cash.schemas import (
    CashBalance,
    CashExportFilters,
    CashHistory,
    CashPage,
    CashQuery,
    CashWindow,
    ImportedTransfer,
    TransferInput,
    TransferPreview,
    TransferRead,
    VoidTransfer,
)
from app.routes.dependencies import (
    PageParams,
    UploadedFile,
    page_of,
    page_params,
    read_csv_upload,
    require_permission,
)
from app.routes.errors import IMPORT_ERROR_RESPONSES
from app.routes.ledger_export import EXPORT_RESPONSES, download_csv, export_ledgers
from app.schemas.common import ImportResult, Page
from app.schemas.import_batch import ImportBatchRead
from app.schemas.ledger import Change
from app.services.import_batches import list_import_batches
from app.services.ledger_export import transfers_csv
from app.services.market_time import market_today

router = APIRouter(prefix="/cash", tags=["cash"])
operations = require_permission(Permission.IMPORT_TRADES)


@router.get("", response_model=CashPage)
def activity(
    query: CashQuery = Depends(),
    page: PageParams = Depends(page_params),
    db: Session = Depends(get_db),
):
    """Filter and sort activity without changing the original running balances."""
    return service.list_cash(db, query, page.limit, page.offset)


@router.get("/history", response_model=CashHistory)
def history(query: Annotated[CashWindow, Query()], db: Session = Depends(get_db)):
    """Return closing balances for one currency on activity days and at the period boundaries."""
    return service.balance_history(db, query)


@router.get("/balances", response_model=list[CashBalance])
def balances(db: Session = Depends(get_db)):
    _, totals = service.cash_history(db, market_today())
    return totals


@router.get(
    "/export",
    response_class=Response,
    responses=EXPORT_RESPONSES,
    dependencies=[Depends(export_ledgers)],
)
def export_transfers(filters: Annotated[CashExportFilters, Query()], db: Session = Depends(get_db)):
    """Download active deposits and withdrawals for the inclusive date range."""
    return download_csv("portview-cash-transfers.csv", transfers_csv(db, filters))


@router.post("", response_model=TransferRead, status_code=201)
def record(data: TransferInput, db: Session = Depends(get_db), user: User = Depends(operations)):
    return service.record_transfer(db, data, user)


@router.post(
    "/import/preview",
    response_model=TransferPreview,
    responses=IMPORT_ERROR_RESPONSES,
    dependencies=[Depends(operations)],
)
def preview_cash_import(
    upload: UploadedFile = Depends(read_csv_upload), db: Session = Depends(get_db)
):
    return imports.preview_transfers(db, upload.content)


@router.post(
    "/import", response_model=ImportResult, status_code=201, responses=IMPORT_ERROR_RESPONSES
)
def import_cash(
    review: str = Form(..., min_length=64, max_length=64),
    user: User = Depends(operations),
    upload: UploadedFile = Depends(read_csv_upload),
    db: Session = Depends(get_db),
):
    count = imports.import_transfers(db, upload.file_name, upload.content, review, user)
    return ImportResult(imported=count)


@router.get("/imports", response_model=Page[ImportBatchRead])
def list_cash_imports(page: PageParams = Depends(page_params), db: Session = Depends(get_db)):
    batches, total = list_import_batches(db, ImportKind.CASH, page.limit, page.offset)
    return page_of([ImportBatchRead.from_batch(batch) for batch in batches], total, page)


@router.get("/imports/{batch_id}/transfers", response_model=list[ImportedTransfer])
def review_cash_import(batch_id: int, db: Session = Depends(get_db)):
    return repository.batch_transfers(db, batch_id)


@router.post("/imports/{batch_id}/rollback", response_model=ImportBatchRead)
def rollback_cash_import(
    batch_id: int, change: Change, db: Session = Depends(get_db), user: User = Depends(operations)
):
    return ImportBatchRead.from_batch(imports.rollback_import(db, batch_id, change, user))


@router.post("/{transfer_id}/void", status_code=204)
def cancel(
    transfer_id: int,
    data: VoidTransfer,
    db: Session = Depends(get_db),
    user: User = Depends(operations),
):
    service.void_transfer(db, transfer_id, data.reason, user)
