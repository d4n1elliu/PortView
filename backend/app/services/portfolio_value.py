from collections import defaultdict
from datetime import timedelta
from decimal import Decimal

from sqlalchemy.orm import Session

from app.domain.pricing import price_status
from app.modules.cash.repository import currencies
from app.modules.cash.service import cash_history
from app.schemas.common import CENTS, round_decimal
from app.schemas.portfolio_risk import RiskPeriod
from app.schemas.portfolio_value import PortfolioValueHistory, PortfolioValuePoint
from app.services.ledger_errors import InvalidEntry
from app.services.market_time import market_today
from app.services.money_weighted import compare_returns
from app.services.portfolio_history import daily_valuations
from app.services.portfolio_performance import period_start
from app.services.prices import list_prices_of_traded_securities
from app.services.splits import active_splits
from app.services.trades import list_trades_oldest_first

ZERO = Decimal("0.00")


def portfolio_value_history(
    db: Session, currency: str, period: RiskPeriod
) -> PortfolioValueHistory:
    if currency not in currencies(db):
        raise InvalidEntry("Choose a portfolio currency.")

    today = market_today()
    result = PortfolioValueHistory(currency=currency, period=period, as_of=today)
    trades = [
        trade
        for trade in list_trades_oldest_first(db, up_to=today)
        if trade.security.currency == currency
    ]
    ids = {trade.security_id for trade in trades}
    splits = active_splits(db, ids)
    entries, _ = cash_history(db, today, trades=trades, splits=splits)
    activity = defaultdict(list)
    for entry in entries:
        if entry.currency == currency:
            activity[entry.effective_date].append(entry)
    if not activity:
        return result

    first = min(activity)
    boundary = period_start(period, today)
    start = max(first, boundary + timedelta(days=1)) if boundary else first
    dates = {start, today, *activity}
    dates.update(s.effective_date for s in splits if first <= s.effective_date <= today)
    if boundary and boundary >= first:
        dates.add(boundary)
    prices = list_prices_of_traded_securities(db, security_ids=ids, up_to=today)
    result.opening_value = ZERO
    opening_stale = False
    cash = net = ZERO
    for day in daily_valuations(trades, prices, splits, extra_dates=dates):
        on = day.point.as_of
        deposits = withdrawals = ZERO
        for entry in activity.get(on, ()):
            cash = entry.balance
            if entry.kind == "deposit":
                deposits += entry.amount
            elif entry.kind == "withdrawal":
                withdrawals -= entry.amount
        net += deposits - withdrawals
        if result.cash_incomplete_from is None and (cash < 0 or day.oversold):
            result.cash_incomplete_from = on
        if on < start and on != boundary:
            continue
        if on not in dates and not day.values and not day.point.unpriced:
            continue

        # Match the statement's per-position rounding and never chart a partial sum.
        holdings = (
            None
            if day.point.unpriced
            else sum((round_decimal(value, CENTS) for value in day.values.values()), ZERO)
        )
        balance = None if result.cash_incomplete_from else cash
        total = None if holdings is None or balance is None else holdings + balance
        if on < start:
            result.opening_value = total
            opening_stale = price_status(day.oldest_close, on) == "stale"
            continue
        result.deposits += deposits
        result.withdrawals += withdrawals
        result.points.append(
            PortfolioValuePoint(
                date=on,
                holdings=holdings,
                cash=balance,
                total=total,
                deposits=deposits,
                withdrawals=withdrawals,
                net_deposits=net,
                stale=price_status(day.oldest_close, on) == "stale",
            )
        )

    closing = result.points[-1].total
    if closing is not None and result.opening_value is not None:
        result.investment_change = (
            closing - result.opening_value - result.deposits + result.withdrawals
        )
    result.returns = compare_returns(result, boundary, opening_stale)
    return result
