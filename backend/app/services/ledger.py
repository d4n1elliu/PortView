import hashlib
import json
from collections import defaultdict
from datetime import UTC, datetime
from decimal import Decimal

from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload

from app.models import ImportBatch, LedgerEvent, Security, StockSplit, Trade, TradeSide, User
from app.schemas.common import CENTS, round_decimal
from app.schemas.ledger import Change, ConfirmTrade, Correction, EntryPreview, TradeInput
from app.services.income import check_income_history
from app.services.ledger_errors import InvalidEntry, LedgerConflict, MatchingTrade, MissingEntry
from app.services.market_time import market_today
from app.services.securities import security_ids_by_ticker
from app.services.splits import active_splits, split_units, timeline
from app.services.trade_csv import ValidatedTrade, validate_row
from app.services.trade_import import lock_securities, trade_key, validate_sales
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


def _validated(data: TradeInput, tickers: set[str]) -> ValidatedTrade:
    trade, errors = validate_row(data.model_dump(), 1, tickers, market_today())
    if trade is None:
        raise InvalidEntry(" ".join(e.message for e in errors))
    return trade


def review_trade(
    db: Session, data: TradeInput, *, lock: bool = False
) -> tuple[EntryPreview, Trade]:
    query = select(Security).where(Security.ticker == data.ticker.upper())
    security = db.scalar(query.with_for_update() if lock else query)
    if security is None:
        raise InvalidEntry("Choose a known ticker.")
    new = _validated(data, {security.ticker})
    ids = {security.id}
    saved = list_trades_oldest_first(db, security_ids=ids)
    splits = active_splits(db, ids)
    errors = validate_sales(saved, [new], splits)
    if errors:
        raise InvalidEntry(errors[0].message)

    key = trade_key(new)
    snapshot = [
        key,
        security.id,
        security.currency,
        [(t.id, t.revision) for t in saved],
        [s.id for s in splits],
    ]
    gross = new.quantity * new.price
    cash = (-gross if new.side == TradeSide.BUY else gross) - new.fees
    preview = EntryPreview(
        currency=security.currency,
        gross=round_decimal(gross, CENTS),
        cash_change=round_decimal(cash, CENTS),
        saved_matches=sum(trade_key(row) == key for row in saved),
        review=hashlib.sha256(json.dumps(snapshot, default=str).encode()).hexdigest(),
    )
    return preview, Trade(
        security_id=security.id,
        trade_date=new.trade_date,
        side=new.side,
        quantity=new.quantity,
        price=new.price,
        fees=new.fees,
    )


def record_trade(db: Session, data: ConfirmTrade, user: User):
    preview, trade = review_trade(db, data, lock=True)
    if preview.review != data.review:
        raise LedgerConflict("The trade or ledger has changed. Review the trade again.")
    if preview.saved_matches and not data.allow_match:
        raise MatchingTrade(
            "Another trade matches these details. Confirm this is a separate trade."
        )
    db.add(trade)
    db.flush()
    db.refresh(trade)
    db.add(
        LedgerEvent(
            actor_id=user.id,
            action="record_trade",
            entity_id=trade.id,
            after=_snapshot(trade, trade.security.ticker),
        )
    )
    db.commit()
    return trade


def _lock_trade(db: Session, trade_id: int, revision: int) -> tuple[Trade, ImportBatch | None]:
    batch_id = db.scalar(select(Trade.import_batch_id).where(Trade.id == trade_id))
    batch = _lock_batch(db, batch_id) if batch_id else None
    trade = db.get(Trade, trade_id, with_for_update=True, populate_existing=True)
    if trade is None:
        raise MissingEntry("Trade not found.")
    if trade.voided_at:
        raise LedgerConflict("This trade has already been voided.")
    if trade.revision != revision:
        raise LedgerConflict("This trade has changed. Reload before changing it.")
    return trade, batch


def correct_trade(db: Session, trade_id: int, change: Correction, user: User):
    trade, batch = _lock_trade(db, trade_id, change.revision)
    ids = security_ids_by_ticker(db)
    new = _validated(change, set(ids))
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


def _check_removal(db: Session, rows: list[Trade]):
    ids = {t.security_id for t in rows}
    removed = {t.id for t in rows}
    lock_securities(db, ids)
    saved = list_trades_oldest_first(db, security_ids=ids)
    proposed = [t for t in saved if t.id not in removed]
    splits = active_splits(db, ids)
    check_sales(saved, proposed, splits, splits)
    check_income_history(db, ids, proposed)


def void_trade(db: Session, trade_id: int, change: Change, user: User):
    trade, batch = _lock_trade(db, trade_id, change.revision)
    _check_removal(db, [trade])
    trade.voided_at = datetime.now(UTC)
    trade.revision += 1
    if batch:
        batch.revision += 1
    db.add(
        LedgerEvent(
            actor_id=user.id,
            action="void_trade",
            entity_id=trade.id,
            reason=change.reason,
            before=_snapshot(trade, trade.security.ticker),
        )
    )
    db.commit()


def rollback_import(db: Session, batch_id: int, change: Change, user: User):
    batch = _lock_batch(db, batch_id)
    if batch.revision != change.revision:
        raise LedgerConflict("This import has changed. Reload and review its trades again.")
    rows = batch_trades(db, batch_id)
    if not rows or len(rows) != batch.row_count:
        raise LedgerConflict("The saved trades do not match the original import count.")
    active = [row for row in rows if row.voided_at is None]
    _check_removal(db, active)
    batch.rolled_back_at = datetime.now(UTC)
    batch.revision += 1
    db.add(
        LedgerEvent(
            actor_id=user.id,
            action="rollback",
            entity_id=batch.id,
            reason=change.reason,
            before={"file": batch.file_name, "trades": len(active)},
        )
    )
    db.commit()
    return batch
