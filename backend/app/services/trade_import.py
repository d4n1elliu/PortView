import hashlib
import json
from collections import Counter
from zoneinfo import ZoneInfo

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import IMPORT_MAX_ROWS, MARKET_TIMEZONE
from app.models import ImportBatch, LedgerEvent, Security, StockSplit, Trade, TradeSide, User
from app.models.import_batch import FILE_NAME_LENGTH
from app.schemas.trade_preview import PreviewRow, TradePreview
from app.services.csv_parsing import (
    ImportDuplicateError,
    ImportRowsError,
    RowError,
    decode_csv,
    read_rows,
)
from app.services.import_batches import find_by_hash
from app.services.market_time import market_today
from app.services.positions import ZERO
from app.services.splits import active_splits, by_ticker, split_units, timeline
from app.services.trade_csv import REQUIRED_COLUMNS, ValidatedTrade, validate_rows
from app.services.trades import list_trades_oldest_first


def trade_key(trade: Trade | ValidatedTrade) -> tuple:
    ticker = trade.ticker if isinstance(trade, ValidatedTrade) else trade.security.ticker
    return ticker, trade.trade_date, trade.side, trade.quantity, trade.price, trade.fees


def lock_securities(db: Session, ids: set[int]) -> None:
    db.scalars(
        select(Security.id).where(Security.id.in_(ids)).order_by(Security.id).with_for_update()
    ).all()


def _review(
    db: Session, content: bytes, keep: set[int], *, lock: bool
) -> tuple[TradePreview, dict[str, int], str]:
    rows = read_rows(decode_csv(content), REQUIRED_COLUMNS, IMPORT_MAX_ROWS)
    securities = {s.ticker: s for s in db.scalars(select(Security))}
    trades, errors = validate_rows(rows, set(securities), market_today())
    if errors:
        raise ImportRowsError(errors)

    ids = {trade.ticker: securities[trade.ticker].id for trade in trades}
    if lock:
        lock_securities(db, set(ids.values()))
    file_hash = hashlib.sha256(content).hexdigest()
    earlier = find_by_hash(db, file_hash)
    if earlier is not None:
        raise ImportDuplicateError(_already_imported(earlier))

    saved = list_trades_oldest_first(db, security_ids=set(ids.values()))
    matches = Counter(trade_key(trade) for trade in saved)
    seen = {}
    preview = []
    selected = []
    fees = {}
    for trade in trades:
        key = trade_key(trade)
        currency = securities[trade.ticker].currency
        first_row = seen.get(key)
        count = matches[key]
        include = (not count and first_row is None) or trade.row_number in keep
        preview.append(
            PreviewRow(
                trade=trade,
                currency=currency,
                saved_matches=count,
                repeats_row=first_row,
                selected=include,
            )
        )
        seen.setdefault(key, trade.row_number)
        if include:
            selected.append(trade)
            fees[currency] = fees.get(currency, ZERO) + trade.fees

    buys = sum(t.side == TradeSide.BUY for t in selected)
    # Bind confirmation to this file, selection and the relevant ledger history.
    splits = active_splits(db, set(ids.values()))
    snapshot = [
        file_hash,
        sorted(keep),
        [(t.id, trade_key(t)) for t in saved],
        sorted(s.id for s in splits),
    ]
    review = hashlib.sha256(json.dumps(snapshot, default=str).encode()).hexdigest()
    return (
        TradePreview(
            rows=preview,
            buys=buys,
            sells=len(selected) - buys,
            fees=fees,
            errors=_validate_sales(saved, selected, splits),
            review=review,
        ),
        ids,
        file_hash,
    )


def preview_trades(db: Session, content: bytes, keep: set[int]) -> TradePreview:
    return _review(db, content, keep, lock=False)[0]


def import_trades_csv(
    db: Session,
    file_name: str,
    content: bytes,
    user: User,
    *,
    keep: set[int] | None = None,
    review: str | None = None,
) -> int:
    preview, security_ids, file_hash = _review(db, content, keep or set(), lock=True)
    duplicates = any(row.saved_matches or row.repeats_row for row in preview.rows)
    if (review is not None or duplicates or keep) and review != preview.review:
        raise ImportDuplicateError(
            "Preview this file again before importing. The trades or selection may have changed."
        )
    if preview.errors:
        raise ImportRowsError(preview.errors)
    trades = [row.trade for row in preview.rows if row.selected]
    if not trades:
        raise ImportDuplicateError("Every row was skipped. Nothing was saved.")

    batch = ImportBatch(
        file_name=file_name[:FILE_NAME_LENGTH],
        file_hash=file_hash,
        row_count=len(trades),
        imported_by_id=user.id,
    )
    db.add(batch)
    db.add_all(
        Trade(
            import_batch=batch,
            security_id=security_ids[trade.ticker],
            trade_date=trade.trade_date,
            side=trade.side,
            quantity=trade.quantity,
            price=trade.price,
            fees=trade.fees,
        )
        for trade in trades
    )
    db.flush()
    db.add(
        LedgerEvent(
            actor_id=user.id,
            action="import",
            entity_id=batch.id,
            after={
                "file": batch.file_name,
                "trades": len(trades),
                "skipped": len(preview.rows) - len(trades),
            },
        )
    )
    db.commit()
    return len(trades)


def _validate_sales(
    saved_trades: list[Trade], trades: list[ValidatedTrade], splits: list[StockSplit]
) -> list[RowError]:
    actions = by_ticker(splits)
    affected = {
        trade.ticker for trade in trades if trade.side == TradeSide.SELL or trade.ticker in actions
    }
    histories: dict[str, list[Trade | ValidatedTrade]] = {ticker: [] for ticker in affected}
    for saved in saved_trades:
        if saved.security.ticker in affected:
            histories[saved.security.ticker].append(saved)
    for trade in trades:
        if trade.ticker in affected:
            histories[trade.ticker].append(trade)

    errors = []
    for ticker, history in histories.items():
        errors.extend(_sale_errors(timeline(history, actions.get(ticker, ()))))
    return sorted(errors, key=lambda error: error.row)


def _sale_errors(history: list[Trade | ValidatedTrade | StockSplit]) -> list[RowError]:
    """Compare one security's balance with and without the proposed trades."""
    original = available = ZERO
    last_sale = None
    errors = []
    for trade in history:
        if isinstance(trade, StockSplit):
            original = split_units(original, trade)
            available = split_units(available, trade)
        elif trade.side == TradeSide.BUY:
            available += trade.quantity
            if isinstance(trade, Trade):
                original += trade.quantity
        elif isinstance(trade, ValidatedTrade):
            if trade.quantity > available:
                message = (
                    f"Cannot sell {trade.quantity.normalize():f} {trade.ticker} "
                    f"on {trade.trade_date}. Available quantity is {available.normalize():f}."
                )
                errors.append(RowError(trade.row_number, "quantity", message))
                continue
            available -= trade.quantity
            last_sale = trade
        else:
            # A backdated sale must not create or worsen a shortfall on a saved sale.
            if last_sale is not None and available < min(original, trade.quantity):
                message = (
                    f"This sale leaves too few units of {last_sale.ticker} "
                    f"for the recorded sale on {trade.trade_date}."
                )
                errors.append(RowError(last_sale.row_number, "quantity", message))
                break
            original = max(original - trade.quantity, ZERO)
            available = max(available - trade.quantity, ZERO)
    return errors


def _already_imported(earlier: ImportBatch) -> str:
    imported_on = earlier.created_at.astimezone(ZoneInfo(MARKET_TIMEZONE)).date()
    return (
        f"This file was already imported as '{earlier.file_name}' on "
        f"{imported_on.day} {imported_on:%b %Y} "
        f"by {earlier.imported_by.name}. Nothing was saved."
    )
