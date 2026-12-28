from dataclasses import dataclass
from datetime import date
from decimal import Decimal

from sqlalchemy import Select, func, select
from sqlalchemy.orm import Session, contains_eager, joinedload

from app.domain.trades import TradeSide, TradeSort
from app.models import ImportBatch, Security, Trade
from app.schemas.security import TradeMarker
from app.schemas.trade import TradeActivity, TradePage, TradeRecord


def active_trade():
    archived = select(ImportBatch.id).where(ImportBatch.rolled_back_at.is_not(None))
    return Trade.voided_at.is_(None) & (
        Trade.import_batch_id.is_(None) | Trade.import_batch_id.not_in(archived)
    )


def trade_markers(db: Session, security_id: int, as_of: date) -> list[TradeMarker]:
    query = (
        select(
            Trade.trade_date,
            Trade.side,
            func.count().label("count"),
            func.sum(Trade.quantity).label("quantity"),
            func.min(Trade.price).label("min_price"),
            func.max(Trade.price).label("max_price"),
        )
        .where(Trade.security_id == security_id, Trade.trade_date <= as_of, active_trade())
        .group_by(Trade.trade_date, Trade.side)
        .order_by(Trade.trade_date, Trade.side)
    )
    return [TradeMarker.model_validate(row) for row in db.execute(query).mappings()]


def first_purchase_dates(db: Session, security_ids: set[int]) -> dict[int, date]:
    query = (
        select(Trade.security_id, func.min(Trade.trade_date))
        .where(
            Trade.security_id.in_(security_ids),
            active_trade(),
            Trade.side == TradeSide.BUY,
        )
        .group_by(Trade.security_id)
    )
    return dict(db.execute(query).all())


# Round each execution before summing so totals match the displayed values.
_GROSS = func.round(Trade.quantity * Trade.price, 2)
_SORT_COLUMNS = {
    TradeSort.TRADE_DATE: Trade.trade_date,
    TradeSort.TICKER: Security.ticker,
    TradeSort.SIDE: Trade.side,
    TradeSort.QUANTITY: Trade.quantity,
    TradeSort.PRICE: Trade.price,
    TradeSort.GROSS: _GROSS,
    TradeSort.FEES: Trade.fees,
}


@dataclass(frozen=True)
class TradeQuery:
    """Which trades to return, and in what order. None means no filter."""

    ticker: str | None = None
    side: TradeSide | None = None
    date_from: date | None = None
    date_to: date | None = None
    sort: TradeSort = TradeSort.TRADE_DATE
    descending: bool = True


def list_trades_oldest_first(
    db: Session, up_to: date | None = None, *, security_ids: set[int] | None = None
) -> list[Trade]:
    """Return matching trades, with their securities, oldest first.

    Give up_to to leave out the trades made after that date.
    """
    statement = (
        select(Trade)
        .where(active_trade())
        .options(joinedload(Trade.security))
        # The id decides the order of trades on the same day.
        .order_by(Trade.trade_date, Trade.id)
    )
    if up_to is not None:
        statement = statement.where(Trade.trade_date <= up_to)
    if security_ids is not None:
        statement = statement.where(Trade.security_id.in_(security_ids))
    return list(db.scalars(statement))


def list_trades(db: Session, query: TradeQuery, limit: int, offset: int) -> tuple[list[Trade], int]:
    """Return one page of the matching trades, and how many match in total."""
    matching = _matching(query)
    total = db.scalar(select(func.count()).select_from(matching.subquery())) or 0
    page = _ordered(matching, query).limit(limit).offset(offset)
    return list(db.scalars(page)), total


def trade_page(db: Session, query: TradeQuery, limit: int, offset: int) -> TradePage:
    matching = _matching(query)
    buy = Trade.side == TradeSide.BUY
    sell = Trade.side == TradeSide.SELL
    totals = (
        matching.with_only_columns(
            Security.currency,
            func.count(Trade.security_id.distinct()).label("securities"),
            func.min(Trade.trade_date).label("first_date"),
            func.max(Trade.trade_date).label("last_date"),
            func.count().filter(buy).label("buys"),
            func.count().filter(sell).label("sells"),
            func.coalesce(func.sum(_GROSS).filter(buy), Decimal("0.00")).label("purchases"),
            func.coalesce(func.sum(_GROSS).filter(sell), Decimal("0.00")).label("sales"),
            func.sum(Trade.fees).label("fees"),
        )
        .group_by(Security.currency)
        .order_by(Security.currency)
    )
    activity = [TradeActivity.model_validate(row) for row in db.execute(totals).mappings()]
    page = _ordered(matching, query).limit(limit).offset(offset)
    return TradePage(
        items=[TradeRecord.from_trade(trade) for trade in db.scalars(page)],
        total=sum(group.buys + group.sells for group in activity),
        limit=limit,
        offset=offset,
        activity=activity,
    )


def list_all_trades(db: Session, query: TradeQuery) -> list[Trade]:
    """Return every matching trade, with its security, in the order asked for."""
    return list(db.scalars(_ordered(_matching(query), query)))


def _matching(query: TradeQuery) -> Select:
    statement = (
        select(Trade)
        .where(active_trade())
        .join_from(Trade, Trade.security)
        .options(contains_eager(Trade.security))
    )
    if query.ticker is not None:
        statement = statement.where(Security.ticker == query.ticker)
    if query.side is not None:
        statement = statement.where(Trade.side == query.side)
    if query.date_from is not None:
        statement = statement.where(Trade.trade_date >= query.date_from)
    if query.date_to is not None:
        statement = statement.where(Trade.trade_date <= query.date_to)
    return statement


def _ordered(statement: Select, query: TradeQuery) -> Select:
    column = _SORT_COLUMNS[query.sort]
    if query.descending:
        return statement.order_by(column.desc(), Trade.id.desc())
    return statement.order_by(column, Trade.id)
