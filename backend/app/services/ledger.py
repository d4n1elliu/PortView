from collections import defaultdict
from datetime import UTC, datetime
from decimal import Decimal

from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload

from app.models import ImportBatch, LedgerEvent, StockSplit, Trade, TradeSide, User
from app.schemas.ledger import Change, Correction
from app.services.income import check_income_history
from app.services.ledger_errors import InvalidEntry, LedgerConflict, MatchingTrade, MissingEntry
from app.services.market_time import market_today
from app.services.securities import security_ids_by_ticker
from app.services.splits import active_splits, split_units, timeline
from app.services.trade_csv import validate_row
from app.services.trade_import import lock_securities, trade_key
from app.services.trades import list_trades_oldest_first


def list_events(db: Session, limit: int, offset: int):
    total = db.scalar(select(func.count()).select_from(LedgerEvent))
    query = (
        select(LedgerEvent).options(joinedload(LedgerEvent.actor)).order_by(LedgerEvent.id.desc())
    )
    return list(db.scalars(query.limit(limit).offset(offset))), total


def batch_trades(db: Session, batch_id: int):
    statement = (
        select(Trade)
        .where(Trade.import_batch_id == batch_id)
        .options(joinedload(Trade.security))
        .order_by(Trade.id)
    )
    return list(db.scalars(statement))


def _lock_batch(db: Session, batch_id: int) -> ImportBatch:
    batch = db.get(ImportBatch, batch_id, with_for_update=True, populate_existing=True)
    if batch is None:
        raise MissingEntry("Import not found.")
    if batch.rolled_back_at:
        raise LedgerConflict("This import has already been rolled back.")
    return batch


def _shortfalls(trades: list[Trade], splits: list[StockSplit]):
    units = defaultdict(Decimal)
    for trade in timeline(sorted(trades, key=lambda t: t.id), splits):
        security = trade.security_id
        if isinstance(trade, StockSplit):
            units[security] = split_units(units[security], trade)
        elif trade.side == TradeSide.BUY:
            units[security] += trade.quantity
        else:
            if trade.quantity > units[security]:
                yield trade, trade.quantity - units[security]
            units[security] = max(Decimal(0), units[security] - trade.quantity)


def check_sales(
    before: list[Trade], after: list[Trade], prior: list[StockSplit], updated: list[StockSplit]
):
    # Existing shortfalls may be repaired, but never increased or moved to another sale.
    old = {(trade.id, trade.security_id): amount for trade, amount in _shortfalls(before, prior)}
    for trade, amount in _shortfalls(after, updated):
        if amount > old.get((trade.id, trade.security_id), 0):
            raise LedgerConflict(
                f"Sale #{trade.id} on {trade.trade_date} would be short by {amount.normalize():f} units. Nothing changed.",
            )


def _snapshot(trade: Trade, ticker: str):
    return {
        "ticker": ticker,
        "trade_date": trade.trade_date.isoformat(),
        "side": trade.side,
        "quantity": str(trade.quantity),
        "price": str(trade.price),
        "fees": str(trade.fees),
        "import_id": trade.import_batch_id,
    }


def correct_trade(db: Session, trade_id: int, change: Correction, user: User):
    batch_id = db.scalar(select(Trade.import_batch_id).where(Trade.id == trade_id))
    batch = _lock_batch(db, batch_id) if batch_id else None
    trade = db.get(Trade, trade_id, with_for_update=True, populate_existing=True)
    if trade is None:
        raise MissingEntry("Trade not found.")
    if trade.revision != change.revision:
        raise LedgerConflict("This trade has changed. Reload before correcting it.")

    ids = security_ids_by_ticker(db)
    new, errors = validate_row(change.model_dump(), 1, set(ids), market_today())
    if errors:
        raise InvalidEntry(" ".join(e.message for e in errors))
    affected = {trade.security_id, ids[new.ticker]}
    lock_securities(db, affected)
    saved = list_trades_oldest_first(db, security_ids=affected)
    key = trade_key(new)
    if key == trade_key(trade):
        raise InvalidEntry("Change at least one trade field.")
    if not change.allow_match and any(key == trade_key(row) for row in saved if row.id != trade_id):
        raise MatchingTrade(
            "Another trade matches these details. Confirm this is a separate trade."
        )
    candidate = Trade(
        id=trade.id,
        security_id=ids[new.ticker],
        trade_date=new.trade_date,
        side=new.side,
        quantity=new.quantity,
        price=new.price,
        fees=new.fees,
    )
    proposed = [candidate if row.id == trade.id else row for row in saved]
    splits = active_splits(db, affected)
    check_sales(saved, proposed, splits, splits)
    check_income_history(db, affected, proposed)

    before = _snapshot(trade, trade.security.ticker)
    trade.security_id = candidate.security_id
    trade.trade_date = new.trade_date
    trade.side = new.side
    trade.quantity = new.quantity
    trade.price = new.price
    trade.fees = new.fees
    trade.revision += 1
    if batch:
        batch.revision += 1
    db.add(
        LedgerEvent(
            actor_id=user.id,
            action="correction",
            entity_id=trade.id,
            reason=change.reason,
            before=before,
            after=_snapshot(trade, new.ticker),
        )
    )
    db.commit()
    db.refresh(trade)
    return trade


def rollback_import(db: Session, batch_id: int, change: Change, user: User):
    batch = _lock_batch(db, batch_id)
    if batch.revision != change.revision:
        raise LedgerConflict("This import has changed. Reload and review its trades again.")
    rows = batch_trades(db, batch_id)
    if not rows or len(rows) != batch.row_count:
        raise LedgerConflict("The saved trades do not match the original import count.")
    ids = {t.security_id for t in rows}
    lock_securities(db, ids)
    saved = list_trades_oldest_first(db, security_ids=ids)
    proposed = [t for t in saved if t.import_batch_id != batch_id]
    splits = active_splits(db, ids)
    check_sales(saved, proposed, splits, splits)
    check_income_history(db, ids, proposed)
    batch.rolled_back_at = datetime.now(UTC)
    batch.revision += 1
    db.add(
        LedgerEvent(
            actor_id=user.id,
            action="rollback",
            entity_id=batch.id,
            reason=change.reason,
            before={"file": batch.file_name, "trades": len(rows)},
        )
    )
    db.commit()
    return batch
