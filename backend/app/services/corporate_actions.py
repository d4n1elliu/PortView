import hashlib
import json
from datetime import UTC, date, datetime

from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload

from app.models import LedgerEvent, Price, Security, StockSplit, User
from app.schemas.common import CENTS, Page, round_decimal, round_optional
from app.schemas.corporate_actions import ConfirmSplit, SplitInput, SplitPreview, SplitRead
from app.schemas.holding import UNIT_COST_PLACES
from app.services.ledger import check_sales
from app.services.ledger_errors import InvalidEntry, LedgerConflict, MissingEntry
from app.services.market_time import market_today
from app.services.positions import apply_split, calculate_position
from app.services.splits import active_splits
from app.services.trade_import import lock_securities
from app.services.trades import list_trades_oldest_first


def list_splits(db: Session, ticker: str | None, limit: int, offset: int):
    query = select(StockSplit)
    if ticker:
        query = query.join(StockSplit.security).where(Security.ticker == ticker.strip().upper())
    total = db.scalar(select(func.count()).select_from(query.subquery()))
    query = query.options(
        joinedload(StockSplit.security),
        joinedload(StockSplit.recorded_by),
        joinedload(StockSplit.reversed_by),
    ).order_by(StockSplit.effective_date.desc(), StockSplit.id.desc())
    return Page[SplitRead](
        items=[SplitRead.from_split(s) for s in db.scalars(query.limit(limit).offset(offset))],
        total=total,
        limit=limit,
        offset=offset,
    )


def review_split(
    db: Session, data: SplitInput, *, lock: bool = False
) -> tuple[SplitPreview, StockSplit]:
    day = data.effective_date
    if day > market_today():
        raise InvalidEntry("Enter an effective date on or before today.")
    if data.new_units == data.old_units:
        raise InvalidEntry("The new and old unit counts must differ.")
    cutoff = date.min if data.legacy_adjusted_from == "all" else data.legacy_adjusted_from
    if cutoff is not None and cutoff >= day:
        raise InvalidEntry("The first adjusted close must precede the split.")
    query = select(Security).where(Security.ticker == data.ticker.upper())
    security = db.scalar(query.with_for_update() if lock else query)
    if security is None:
        raise InvalidEntry("Choose a known ticker.")

    ids = {security.id}
    prior = active_splits(db, ids)
    if any(s.effective_date == day for s in prior):
        raise LedgerConflict(
            f"{security.ticker} already has a split on {day}. Reverse it before recording a replacement."
        )
    split = StockSplit(
        security_id=security.id,
        effective_date=day,
        new_units=data.new_units,
        old_units=data.old_units,
        legacy_adjusted_from=cutoff,
    )
    trades = list_trades_oldest_first(db, security_ids=ids)
    check_sales(trades, trades, prior, [*prior, split])
    before = calculate_position(
        (t for t in trades if t.trade_date < day),
        (s for s in prior if s.effective_date < day),
    )
    after = apply_split(before, split)
    legacy_prices = db.scalar(
        select(func.count(Price.id)).where(
            Price.security_id == security.id,
            Price.price_date < day,
            Price.adjusted_through.is_(None),
        )
    )
    snapshot = [
        security.id,
        day,
        split.new_units,
        split.old_units,
        cutoff,
        legacy_prices,
        [(t.id, t.revision) for t in trades],
        [s.id for s in prior],
    ]
    preview = SplitPreview(
        currency=security.currency,
        units_before=before.quantity,
        units_after=after.quantity,
        average_cost_before=round_optional(before.average_cost, UNIT_COST_PLACES),
        average_cost_after=round_optional(after.average_cost, UNIT_COST_PLACES),
        cost_basis=round_decimal(before.cost_basis, CENTS),
        legacy_prices=legacy_prices,
        review=hashlib.sha256(json.dumps(snapshot, default=str).encode()).hexdigest(),
    )
    return preview, split


def record_split(db: Session, data: ConfirmSplit, user: User):
    preview, split = review_split(db, data, lock=True)
    if data.review != preview.review:
        raise LedgerConflict("The split or ledger has changed. Preview the split again.")
    split.recorded_by = user
    db.add(split)
    db.flush()
    result = SplitRead.from_split(split)
    db.add(
        LedgerEvent(
            actor_id=user.id,
            action="split",
            entity_id=split.id,
            after=result.model_dump(mode="json"),
        )
    )
    db.commit()
    return result


def reverse_split(db: Session, split_id: int, reason: str, user: User):
    split = db.get(StockSplit, split_id, with_for_update=True, populate_existing=True)
    if split is None:
        raise MissingEntry("Split not found.")
    if split.reversed_at:
        raise LedgerConflict("This split has already been reversed.")
    ids = {split.security_id}
    lock_securities(db, ids)
    trades = list_trades_oldest_first(db, security_ids=ids)
    prior = active_splits(db, ids)
    check_sales(trades, trades, prior, [s for s in prior if s.id != split.id])
    before = SplitRead.from_split(split)
    split.reversed_at = datetime.now(UTC)
    split.reversed_by = user
    split.reversal_reason = reason
    db.add(
        LedgerEvent(
            actor_id=user.id,
            action="reverse_split",
            entity_id=split.id,
            reason=reason,
            before=before.model_dump(mode="json"),
        )
    )
    db.commit()
