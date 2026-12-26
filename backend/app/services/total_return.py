from bisect import bisect_left
from collections import defaultdict
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from datetime import date
from decimal import Decimal

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.config import BENCHMARK_TICKER
from app.models import BenchmarkPrice, IncomePayment, Price, Security
from app.services.ledger_errors import InvalidEntry
from app.services.market_time import market_today
from app.services.portfolio_history import HistoryPoint, build_portfolio_history
from app.services.portfolio_performance import (
    SINCE_INCEPTION,
    Benchmark,
    Performance,
    build_performance,
)
from app.services.positions import ZERO
from app.services.prices import list_prices_of_traded_securities
from app.services.splits import active_splits
from app.services.trades import list_trades_oldest_first


@dataclass(frozen=True)
class Attribution:
    price_return: Decimal
    income_contribution: Decimal
    cash_income: Decimal


@dataclass(frozen=True)
class TotalReturn:
    performance: Performance
    attribution: dict[str, Attribution]
    pending_income: Decimal
    excluded_income: Decimal
    currency: str | None


@dataclass(frozen=True)
class MatchedIncome:
    by_day: dict[date, dict[str, Decimal]]
    pending: Decimal = ZERO
    excluded: Decimal = ZERO

    @property
    def totals(self) -> dict[date, Decimal]:
        return {day: sum(payments.values(), ZERO) for day, payments in self.by_day.items()}


def match_income(
    db: Session,
    today: date,
    prices: Sequence[Price],
    points: Sequence[HistoryPoint],
    *,
    currency: str | None = None,
) -> MatchedIncome:
    first_close = {}
    for price in prices:
        first_close[price.security_id] = min(
            first_close.get(price.security_id, date.max), price.price_date
        )
    query = (
        select(
            IncomePayment.security_id,
            Security.ticker,
            IncomePayment.paid_on,
            func.sum(IncomePayment.amount),
        )
        .join(Security)
        .where(IncomePayment.voided_at.is_(None), IncomePayment.paid_on <= today)
        .group_by(IncomePayment.security_id, Security.ticker, IncomePayment.paid_on)
    )
    if currency is not None:
        query = query.where(Security.currency == currency)
    payments = db.execute(query).all()
    days = [point.as_of for point in points]
    income = defaultdict(lambda: defaultdict(Decimal))
    excluded = pending = ZERO
    for security_id, ticker, paid_on, amount in payments:
        index = bisect_left(days, paid_on)
        if index == len(days):
            pending += amount
        elif paid_on < days[0] or days[index] < first_close.get(security_id, date.max):
            excluded += amount
        else:
            income[days[index]][ticker] += amount
    return MatchedIncome(income, pending, excluded)


def adjusted_closes(db: Session, currency: str | None, today: date) -> dict[date, Decimal]:
    return dict(
        db.execute(
            select(BenchmarkPrice.price_date, BenchmarkPrice.adjusted_close)
            .join(Security)
            .where(
                Security.ticker == BENCHMARK_TICKER,
                Security.currency == currency,
                BenchmarkPrice.price_date <= today,
            )
        ).all()
    )


def list_total_return(db: Session) -> TotalReturn:
    today = market_today()
    trades = list_trades_oldest_first(db, up_to=today)
    currencies = {trade.security.currency for trade in trades}
    if len(currencies) > 1:
        raise InvalidEntry("Total return requires a single portfolio currency.")
    currency = next(iter(currencies), None)
    prices = list_prices_of_traded_securities(db)
    points = build_portfolio_history(trades, prices, active_splits(db))
    income = match_income(db, today, prices, points)
    adjusted = adjusted_closes(db, currency, today)
    return build_total_return(
        points,
        income.totals,
        adjusted,
        currency=currency,
        pending=income.pending,
        excluded=income.excluded,
    )


def build_total_return(
    points: Sequence[HistoryPoint],
    income: Mapping[date, Decimal],
    adjusted: Mapping[date, Decimal],
    *,
    currency: str | None,
    pending: Decimal = ZERO,
    excluded: Decimal = ZERO,
) -> TotalReturn:
    # Only compare periods covered by one continuous adjusted series through the last valuation.
    comparable = {}
    for point in reversed(points):
        if point.as_of not in adjusted:
            break
        comparable[point.as_of] = adjusted[point.as_of]
    benchmark = Benchmark(BENCHMARK_TICKER, comparable)
    price = build_performance(points)
    total = build_performance(points, benchmark, income=income)
    attribution = {}
    for base, period in zip(price.periods, total.periods, strict=True):
        if period.portfolio_return is None or base.portfolio_return is None:
            continue
        received = sum(
            (
                amount
                for day, amount in income.items()
                if period.period == SINCE_INCEPTION or day > period.start
            ),
            ZERO,
        )
        attribution[period.period] = Attribution(
            base.portfolio_return,
            period.portfolio_return - base.portfolio_return,
            received,
        )
    return TotalReturn(total, attribution, pending, excluded, currency)
