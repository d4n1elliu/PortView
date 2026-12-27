from collections import defaultdict
from collections.abc import Iterable
from datetime import date, timedelta
from decimal import Decimal

from sqlalchemy.orm import Session

from app.modules.cash.repository import currencies
from app.modules.cash.service import cash_history
from app.schemas.common import CENTS, FRACTION_PLACES, round_decimal
from app.schemas.statement import PositionMark, Statement, StatementBalance, StatementPosition
from app.services.holdings import Holding, build_holdings
from app.services.ledger_errors import InvalidEntry
from app.services.market_time import market_today
from app.services.prices import latest_prices
from app.services.splits import active_splits
from app.services.trades import list_trades_oldest_first

ZERO = Decimal("0.00")


def _sum(values: Iterable[Decimal | None]) -> Decimal | None:
    total = ZERO
    for value in values:
        if value is None:
            return None
        total += value
    return total


def _mark(holding: Holding | None) -> PositionMark:
    if not holding or not holding.position.is_open:
        return PositionMark(quantity=ZERO, value=ZERO)
    valuation = holding.valuation
    return PositionMark(
        quantity=round_decimal(holding.position.quantity, FRACTION_PLACES),
        price=round_decimal(valuation.last_price, FRACTION_PLACES) if valuation else None,
        price_date=valuation.price_date if valuation else None,
        price_status=holding.price_status,
        value=round_decimal(valuation.market_value, CENTS) if valuation else None,
    )


def _balance(day: date, marks: Iterable[PositionMark], cash: Decimal | None) -> StatementBalance:
    holdings = _sum(mark.value for mark in marks)
    return StatementBalance(as_of=day, holdings=holdings, cash=cash, total=_sum([holdings, cash]))


def build_statement(
    db: Session, currency: str, date_from: date | None = None, date_to: date | None = None
) -> Statement:
    statement, _ = statement_with_transfers(db, currency, date_from, date_to)
    return statement


def statement_with_transfers(
    db: Session, currency: str, date_from: date | None, date_to: date | None
) -> tuple[Statement, list[tuple[date, Decimal]]]:
    today = market_today()
    end = date_to or today
    start = date_from or end.replace(day=1)
    if start == date.min or start > end or end > today:
        raise InvalidEntry("Choose a valid period ending on or before today.")
    choices = currencies(db)
    if currency not in choices:
        raise InvalidEntry("Choose a portfolio currency.")
    trades = list_trades_oldest_first(db, up_to=end)
    splits = active_splits(db)

    def holdings_on(day: date) -> list[Holding]:
        return build_holdings(
            (t for t in trades if t.security.currency == currency and t.trade_date <= day),
            include_closed=True,
            prices=latest_prices(db, up_to=day),
            as_of=day,
            splits=splits,
        )

    opening_day = start - timedelta(days=1)
    opening = {h.security.ticker: h for h in holdings_on(opening_day)}
    closing = holdings_on(end)
    entries, balances = cash_history(db, end, trades=trades, splits=splits)
    balance = next((b for b in balances if b.currency == currency), None)
    shortfall = balance.first_shortfall_on if balance else None
    oversold = bool(balance and balance.oversold)
    before = ZERO
    movement = defaultdict(lambda: ZERO)
    trade_cash = defaultdict(lambda: ZERO)
    payments = defaultdict(lambda: ZERO)
    transfers = []
    for entry in entries:
        if entry.currency != currency:
            continue
        if entry.effective_date < start:
            before = entry.balance
            continue
        movement[entry.kind] += entry.amount
        if entry.kind in ("buy", "sell"):
            trade_cash[entry.reference] += entry.amount
        elif entry.kind in ("dividend", "distribution"):
            payments[entry.reference] += entry.amount
        elif entry.kind in ("deposit", "withdrawal"):
            transfers.append((entry.effective_date, -entry.amount))

    rows = []
    for holding in closing:
        ticker = holding.security.ticker
        first, last = _mark(opening.get(ticker)), _mark(holding)
        short = holding.position.oversold_quantity > 0
        if not (
            first.quantity or last.quantity or short or ticker in trade_cash or ticker in payments
        ):
            continue
        # Trade cash is signed and includes fees. A sale offsets the fall in units held.
        gain = None
        if not short and first.value is not None and last.value is not None:
            gain = last.value - first.value + trade_cash[ticker] + payments[ticker]
        rows.append(
            StatementPosition(
                ticker=ticker,
                name=holding.security.name,
                sector=holding.security.sector,
                opening=first,
                closing=last,
                trade_cash=None if short else trade_cash[ticker],
                income=payments[ticker],
                pnl=gain,
                oversold=short,
            )
        )

    opening_invalid = (shortfall and shortfall < start) or any(
        h.position.oversold_quantity for h in opening.values()
    )
    cash = balance.balance if balance else ZERO
    statement = Statement(
        date_from=start,
        date_to=end,
        currency=currency,
        market_date=today,
        currencies=choices,
        opening=_balance(
            opening_day, (r.opening for r in rows), None if opening_invalid else before
        ),
        closing=_balance(end, (r.closing for r in rows), None if shortfall or oversold else cash),
        deposits=movement["deposit"],
        withdrawals=-movement["withdrawal"],
        purchases=-movement["buy"],
        sales=None if oversold else movement["sell"],
        income=movement["dividend"] + movement["distribution"],
        pnl=_sum(r.pnl for r in rows),
        first_shortfall_on=shortfall,
        positions=rows,
        has_history=balance is not None,
    )
    return statement, transfers
