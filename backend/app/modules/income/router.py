from typing import Annotated

from fastapi import APIRouter, Depends, Form, Query, Response
from sqlalchemy.orm import Session

from app.database import get_db
from app.domain.permissions import Permission
from app.models import User
from app.models.import_batch import ImportKind
from app.modules.income import imports, repository
from app.modules.income.analytics import compare_income
from app.modules.income.schemas import (
    IncomeAnalytics,
    IncomeExportFilters,
    IncomePage,
    IncomePreview,
    PaymentInput,
    PaymentQuery,
    PaymentRead,
    VoidPayment,
)
from app.modules.income.service import list_income, record_payment, void_payment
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
from app.services.ledger_export import payments_csv

router = APIRouter(prefix="/income", tags=["income"])
operations = require_permission(Permission.IMPORT_TRADES)


@router.get("", response_model=IncomePage)
def payments(
    query: PaymentQuery = Depends(),
    page: PageParams = Depends(page_params),
    db: Session = Depends(get_db),
):
    """List active payments and summarise all matching pages by currency."""
    return list_income(db, query, page.limit, page.offset)


@router.get("/analytics", response_model=IncomeAnalytics)
def analytics(
    ticker: str | None = Query(None, max_length=12),
    year: int | None = Query(None, ge=2, le=9999),
    db: Session = Depends(get_db),
):
    return compare_income(db, ticker, year)


@router.get(
    "/export",
    response_class=Response,
    responses=EXPORT_RESPONSES,
    dependencies=[Depends(export_ledgers)],
)
def export_payments(
    filters: Annotated[IncomeExportFilters, Query()], db: Session = Depends(get_db)
):
    """Download active dividends and distributions for the inclusive date range."""
    return download_csv("portview-income-payments.csv", payments_csv(db, filters))


@router.post("", response_model=PaymentRead, status_code=201)
def record(data: PaymentInput, db: Session = Depends(get_db), user: User = Depends(operations)):
    return record_payment(db, data, user)


@router.post(
    "/import/preview",
    response_model=IncomePreview,
    responses=IMPORT_ERROR_RESPONSES,
    dependencies=[Depends(operations)],
)
def preview_income_import(
    upload: UploadedFile = Depends(read_csv_upload), db: Session = Depends(get_db)
):
    return imports.preview_payments(db, upload.content)


@router.post(
    "/import", response_model=ImportResult, status_code=201, responses=IMPORT_ERROR_RESPONSES
)
def import_income(
    review: str = Form(..., min_length=64, max_length=64),
    user: User = Depends(operations),
    upload: UploadedFile = Depends(read_csv_upload),
    db: Session = Depends(get_db),
):
    count = imports.import_payments(db, upload.file_name, upload.content, review, user)
    return ImportResult(imported=count)


@router.get("/imports", response_model=Page[ImportBatchRead])
def list_income_imports(page: PageParams = Depends(page_params), db: Session = Depends(get_db)):
    batches, total = list_import_batches(db, ImportKind.INCOME, page.limit, page.offset)
    return page_of([ImportBatchRead.from_batch(batch) for batch in batches], total, page)


@router.get("/imports/{batch_id}/payments", response_model=list[PaymentRead])
def review_income_import(batch_id: int, db: Session = Depends(get_db)):
    return [PaymentRead.from_payment(p) for p in repository.batch_payments(db, batch_id)]


@router.post("/imports/{batch_id}/rollback", response_model=ImportBatchRead)
def rollback_income_import(
    batch_id: int, change: Change, db: Session = Depends(get_db), user: User = Depends(operations)
):
    return ImportBatchRead.from_batch(imports.rollback_import(db, batch_id, change, user))


@router.post("/{payment_id}/void", status_code=204)
def cancel(
    payment_id: int,
    data: VoidPayment,
    db: Session = Depends(get_db),
    user: User = Depends(operations),
):
    void_payment(db, payment_id, data.reason, user)
