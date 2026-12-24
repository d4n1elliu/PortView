"""Import a CSV file of trades into the database."""

import hashlib
from zoneinfo import ZoneInfo

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import IMPORT_MAX_ROWS, MARKET_TIMEZONE
from app.models import ImportBatch, Security, Trade, TradeSide, User
from app.models.import_batch import FILE_NAME_LENGTH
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
from app.services.securities import security_ids_by_ticker
from app.services.trade_csv import REQUIRED_COLUMNS, ValidatedTrade, validate_rows
from app.services.trades import list_trades_oldest_first


def import_trades_csv(db: Session, file_name: str, content: bytes, user: User) -> int:
    """Save every row of a trades CSV, or save nothing.

    Returns the number of trades imported. Raises ImportDuplicateError if the
    same file was imported before, ImportFileError if the file cannot be
    read, or ImportRowsError if any row is invalid.
    """
    rows = read_rows(decode_csv(content), REQUIRED_COLUMNS, IMPORT_MAX_ROWS)
    security_ids = security_ids_by_ticker(db)

    trades, errors = validate_rows(rows, set(security_ids), market_today())
    if errors:
        raise ImportRowsError(errors)

    # Lock in a consistent order so concurrent imports cannot sell the same units.
    affected = {security_ids[trade.ticker] for trade in trades}
    db.scalars(
        select(Security.id).where(Security.id.in_(affected)).order_by(Security.id).with_for_update()
    ).all()
    file_hash = hashlib.sha256(content).hexdigest()
    earlier = find_by_hash(db, file_hash)
    if earlier is not None:
        raise ImportDuplicateError(_already_imported(earlier))

    _validate_sales(db, trades, security_ids)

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
    # One transaction: if any insert fails, the database undoes them all.
    db.commit()
    return len(trades)


def _validate_sales(
    db: Session, trades: list[ValidatedTrade], security_ids: dict[str, int]
) -> None:
    sold = {trade.ticker for trade in trades if trade.side == TradeSide.SELL}
    if not sold:
        return

    histories: dict[str, list[Trade | ValidatedTrade]] = {ticker: [] for ticker in sold}
    ids = {security_ids[ticker] for ticker in sold}
    for saved in list_trades_oldest_first(db, security_ids=ids):
        histories[saved.security.ticker].append(saved)
    for trade in trades:
        if trade.ticker in sold:
            histories[trade.ticker].append(trade)

    errors = []
    for history in histories.values():
        # A stable sort keeps saved trades first, then CSV rows in file order on the same date.
        history.sort(key=lambda trade: trade.trade_date)
        errors.extend(_sale_errors(history))
    if errors:
        raise ImportRowsError(sorted(errors, key=lambda error: error.row))


def _sale_errors(history: list[Trade | ValidatedTrade]) -> list[RowError]:
    """Compare one security's balance with and without the proposed trades."""
    original = available = ZERO
    last_sale = None
    errors = []
    for trade in history:
        if trade.side == TradeSide.BUY:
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
