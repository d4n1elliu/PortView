from datetime import date

from fastapi import APIRouter, Depends, Form, HTTPException, Query, Response, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.domain.permissions import Permission
from app.domain.trades import TradeSide, TradeSort
from app.models import User
from app.models.import_batch import ImportKind
from app.routes.dependencies import (
    PageParams,
    SortOrder,
    UploadedFile,
    get_current_user,
    page_of,
    page_params,
    read_csv_upload,
    require_permission,
)
from app.routes.errors import IMPORT_ERROR_RESPONSES
from app.schemas.common import ImportResult, Page
from app.schemas.import_batch import ImportBatchRead
from app.schemas.ledger import Change, ConfirmTrade, Correction, EntryPreview, EventRead, TradeInput
from app.schemas.trade import TradeRead
from app.schemas.trade_preview import TradePreview
from app.services import import_batches as import_batches_service
from app.services import ledger
from app.services import trades as trades_service
from app.services.trade_export import trades_to_csv
from app.services.trade_import import import_trades_csv, preview_trades
from app.services.trades import TradeQuery

router = APIRouter(prefix="/trades", tags=["trades"])

operations = require_permission(Permission.IMPORT_TRADES)
EXPORT_FILE_NAME = "trades.csv"


def trade_query(
    ticker: str | None = Query(None, max_length=12, description="Only this ticker."),
    side: TradeSide | None = Query(None, description="Only buys or only sells."),
    date_from: date | None = Query(None, description="Only trades on or after this date."),
    date_to: date | None = Query(None, description="Only trades on or before this date."),
    sort: TradeSort = Query(TradeSort.TRADE_DATE, description="The column to order by."),
    order: SortOrder = Query(SortOrder.DESC, description="Ascending or descending."),
) -> TradeQuery:
    """Read the filters and the order from the query string. Use with Depends()."""
    if date_from and date_to and date_from > date_to:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, "The start date must not be after the end date."
        )
    return TradeQuery(
        ticker=(ticker or "").strip().upper() or None,
        side=side,
        date_from=date_from,
        date_to=date_to,
        sort=sort,
        descending=order == SortOrder.DESC,
    )


@router.get("", response_model=Page[TradeRead])
def list_trades(
    query: TradeQuery = Depends(trade_query),
    page: PageParams = Depends(page_params),
    db: Session = Depends(get_db),
):
    """List the trades that match the filters. Newest first unless another order is asked for."""
    trades, total = trades_service.list_trades(db, query, limit=page.limit, offset=page.offset)
    return page_of([TradeRead.from_trade(trade) for trade in trades], total, page)


@router.post("/preview", response_model=EntryPreview, dependencies=[Depends(operations)])
def preview_trade(data: TradeInput, db: Session = Depends(get_db)):
    preview, _ = ledger.review_trade(db, data)
    return preview


@router.post("", response_model=TradeRead, status_code=201)
def record_trade(
    data: ConfirmTrade, db: Session = Depends(get_db), user: User = Depends(operations)
):
    return TradeRead.from_trade(ledger.record_trade(db, data, user))


@router.get(
    "/export",
    response_class=Response,
    responses={200: {"content": {"text/csv": {"schema": {"type": "string"}}}}},
    dependencies=[Depends(require_permission(Permission.EXPORT_TRADES))],
)
def export_trades(query: TradeQuery = Depends(trade_query), db: Session = Depends(get_db)):
    """Download every trade that matches the filters as a CSV file.

    Needs the permission to export trades.
    """
    return Response(
        trades_to_csv(trades_service.list_all_trades(db, query)),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{EXPORT_FILE_NAME}"'},
    )


@router.get("/imports", response_model=Page[ImportBatchRead])
def list_imports(page: PageParams = Depends(page_params), db: Session = Depends(get_db)):
    """List the files that have been imported, newest first."""
    batches, total = import_batches_service.list_import_batches(
        db, ImportKind.TRADES, limit=page.limit, offset=page.offset
    )
    return page_of([ImportBatchRead.from_batch(batch) for batch in batches], total, page)


def kept_rows(keep: str = Form("")) -> set[int]:
    if not keep:
        return set()
    try:
        return {int(row) for row in keep.split(",")}
    except ValueError:
        raise HTTPException(422, "Invalid row selection.") from None


@router.post(
    "/import/preview",
    response_model=TradePreview,
    responses=IMPORT_ERROR_RESPONSES,
    dependencies=[Depends(operations)],
)
def preview_import(
    upload: UploadedFile = Depends(read_csv_upload),
    keep: set[int] = Depends(kept_rows),
    db: Session = Depends(get_db),
):
    return preview_trades(db, upload.content, keep)


@router.post(
    "/import",
    response_model=ImportResult,
    status_code=status.HTTP_201_CREATED,
    responses=IMPORT_ERROR_RESPONSES,
    dependencies=[Depends(operations)],
)
def import_trades(
    keep: set[int] = Depends(kept_rows),
    review: str | None = Form(None),
    upload: UploadedFile = Depends(read_csv_upload),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Recheck and save the selected rows atomically. Matches require a current preview."""
    return ImportResult(
        imported=import_trades_csv(
            db, upload.file_name, upload.content, user, keep=keep, review=review
        )
    )


@router.get("/events", response_model=Page[EventRead])
def activity(page: PageParams = Depends(page_params), db: Session = Depends(get_db)):
    events, total = ledger.list_events(db, page.limit, page.offset)
    return page_of([EventRead.from_event(event) for event in events], total, page)


@router.get("/imports/{batch_id}/trades", response_model=list[TradeRead])
def review_batch(batch_id: int, db: Session = Depends(get_db)):
    return [TradeRead.from_trade(row) for row in ledger.batch_trades(db, batch_id)]


@router.post("/{trade_id}/correct", response_model=TradeRead)
def correct(
    trade_id: int,
    change: Correction,
    db: Session = Depends(get_db),
    user: User = Depends(operations),
):
    return TradeRead.from_trade(ledger.correct_trade(db, trade_id, change, user))


@router.post("/{trade_id}/void", status_code=204)
def void_trade(
    trade_id: int, change: Change, db: Session = Depends(get_db), user: User = Depends(operations)
):
    ledger.void_trade(db, trade_id, change, user)


@router.post("/imports/{batch_id}/rollback", response_model=ImportBatchRead)
def rollback(
    batch_id: int, change: Change, db: Session = Depends(get_db), user: User = Depends(operations)
):
    return ImportBatchRead.from_batch(ledger.rollback_import(db, batch_id, change, user))
