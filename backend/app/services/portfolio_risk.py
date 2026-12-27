from collections.abc import Sequence
from datetime import date
from decimal import Decimal
from itertools import pairwise
from statistics import stdev

from sqlalchemy.orm import Session

from app.config import BENCHMARK_TICKER
from app.schemas.common import FRACTION_PLACES, round_decimal, round_optional
from app.schemas.portfolio_risk import (
    DrawdownPoint,
    ReturnBasis,
    RiskMetrics,
    RiskPeriod,
    RiskReport,
)
from app.services.ledger_errors import InvalidEntry
from app.services.market_time import market_today
from app.services.portfolio_history import build_portfolio_history
from app.services.portfolio_performance import ONE, SINCE_INCEPTION, Performance, build_performance
from app.services.positions import ZERO
from app.services.prices import list_prices_of_security, list_prices_of_traded_securities
from app.services.securities import find_by_ticker
from app.services.splits import active_splits
from app.services.total_return import list_total_return
from app.services.trades import list_trades_oldest_first

ANNUAL_SCALE = Decimal(252).sqrt()


def _price_performance(db: Session):
    trades = list_trades_oldest_first(db, up_to=market_today())
    currencies = {trade.security.currency for trade in trades}
    if len(currencies) > 1:
        raise InvalidEntry("Risk analysis requires a single portfolio currency.")
    history = build_portfolio_history(
        trades, list_prices_of_traded_securities(db), active_splits(db)
    )
    security = find_by_ticker(db, BENCHMARK_TICKER)
    closes = {}
    if security and security.currency in currencies:
        closes = {p.price_date: p.close for p in list_prices_of_security(db, security.id)}
    return build_performance(history), closes


def list_risk(db: Session, basis: ReturnBasis, period: RiskPeriod) -> RiskReport:
    if basis == "total":
        return total_return_risk(db, period, as_of=market_today())
    performance, closes = _price_performance(db)
    return _risk_report(basis, period, performance, closes)


def total_return_risk(db: Session, period: RiskPeriod, *, as_of: date) -> RiskReport:
    performance = list_total_return(db, as_of=as_of).performance
    closes = {p.as_of: p.benchmark for p in performance.growth if p.benchmark is not None}
    return _risk_report("total", period, performance, closes)


def _risk_report(
    basis: ReturnBasis, period: RiskPeriod, performance: Performance, closes: dict[date, Decimal]
) -> RiskReport:
    start = next(p.start for p in performance.periods if p.period == period)
    report = RiskReport(basis=basis, period=period, start_date=start, as_of=performance.as_of)
    if start is None:
        return report
    points = [p for p in performance.growth if p.as_of >= start]
    dates = [p.as_of for p in points]
    report.observations = len(points) - 1
    if report.observations == 0:
        return report

    report.sparse_history = sparse_history(dates)
    report.portfolio, portfolio = measure_risk(
        dates,
        [p.growth for p in points],
        opening=ONE if period == SINCE_INCEPTION else points[0].growth,
        sparse=report.sparse_history,
    )
    # Carrying a missing benchmark close forward would introduce a false flat return.
    comparison = None
    if all(day in closes and closes[day] > ZERO for day in dates):
        report.benchmark, comparison = measure_risk(
            dates,
            [closes[day] for day in dates],
            opening=closes[start],
            sparse=report.sparse_history,
        )
        report.benchmark_ticker = BENCHMARK_TICKER
    report.drawdowns = [
        DrawdownPoint(
            as_of=day, portfolio=portfolio[i], benchmark=comparison[i] if comparison else None
        )
        for i, day in enumerate(dates)
    ]
    return report


def sparse_history(dates: Sequence[date]) -> bool:
    # Weekly or monthly observations cannot be annualised as daily returns.
    return (dates[-1] - dates[0]).days > 2 * (len(dates) - 1) or any(
        (end - start).days > 7 for start, end in pairwise(dates)
    )


def measure_risk(
    dates: Sequence[date], levels: Sequence[Decimal], *, opening: Decimal, sparse: bool = False
) -> tuple[RiskMetrics, list[Decimal]]:
    if opening <= ZERO or min(levels) < ZERO:
        raise InvalidEntry(
            "Risk is unavailable for negative growth or a non-positive starting value."
        )
    high = opening
    high_day = dates[0]
    worst = ZERO
    peak = trough = recovered = None
    drawdowns = []
    for day, level in zip(dates, levels, strict=True):
        # Compounded decimal returns can land a rounding unit below an equal high.
        if level >= high or high - level <= high * Decimal("1e-22"):
            if trough is not None and recovered is None:
                recovered = day
            high = max(high, level)
            high_day = day
            drawdown = ZERO
        else:
            drawdown = level / high - ONE
            if drawdown < worst:
                worst = drawdown
                peak, trough, recovered = high_day, day, None
        drawdowns.append(round_decimal(drawdown, FRACTION_PLACES))

    volatility = None
    if not sparse and len(levels) >= 3 and all(levels[:-1]):
        returns = [end / start - ONE for start, end in pairwise(levels)]
        volatility = stdev(returns) * ANNUAL_SCALE
    latest = dates[-1]
    metrics = RiskMetrics(
        annualised_volatility=round_optional(volatility, FRACTION_PLACES),
        current_drawdown=drawdowns[-1],
        current_peak_date=high_day,
        current_drawdown_days=(latest - high_day).days,
        max_drawdown=round_decimal(worst, FRACTION_PLACES),
        peak_date=peak,
        trough_date=trough,
        recovery_date=recovered,
        recovery_days=(recovered - trough).days if recovered and trough else None,
        duration_days=((recovered or latest) - peak).days if peak else None,
    )
    return metrics, drawdowns
