from collections import defaultdict
from collections.abc import Iterable
from datetime import date
from decimal import Decimal, localcontext
from itertools import pairwise

from app.schemas.common import round_decimal
from app.schemas.portfolio_value import (
    InvestorFlow,
    PortfolioReturns,
    PortfolioValueHistory,
    PortfolioValuePoint,
    ReturnRate,
)

ONE = Decimal(1)
YEAR = 365
PRECISION = Decimal("0.00000001")
MAX_GROWTH = Decimal("1e12")
TOO_SHORT = "Returns need funding and a valuation or withdrawal on a later date."
UNRELIABLE = "These cash flows do not give a reliable, unique XIRR."
BOUNDARIES = "Returns need current opening and closing prices."
FUNDING = "Returns need complete cash and trade history."


def _rate(growth: Decimal, days: int) -> ReturnRate:
    if not 0 <= growth <= MAX_GROWTH:
        return ReturnRate(reason="The result is outside the supported range.")
    annualised = None
    if days >= YEAR:
        annualised = round_decimal(growth ** (Decimal(YEAR) / days) - ONE, PRECISION)
    return ReturnRate(period_return=round_decimal(growth - ONE, PRECISION), annualised=annualised)


def _net_flows(flows: Iterable[tuple[date, Decimal]]) -> list[tuple[date, Decimal]]:
    daily = defaultdict(Decimal)
    for day, amount in flows:
        daily[day] += amount
    return sorted((day, amount) for day, amount in daily.items() if amount)


def money_weighted_return(flows: Iterable[tuple[date, Decimal]]) -> ReturnRate:
    return _solve(_net_flows(flows))


def _solve(dated: list[tuple[date, Decimal]]) -> ReturnRate:
    """Solve XNPV = 0 in daily growth factors, then compound over the actual dates."""
    if len(dated) < 2:
        return ReturnRate(reason=TOO_SHORT)
    if dated[0][1] >= 0 or dated[-1][1] <= 0:
        return ReturnRate(reason=UNRELIABLE)

    days = (dated[-1][0] - dated[0][0]).days
    if len(dated) == 2:
        growth = dated[-1][1] / -dated[0][1]
        if not ONE / MAX_GROWTH <= growth <= MAX_GROWTH:
            return ReturnRate(reason=UNRELIABLE)
        return _rate(growth, days)
    intervals = [
        ((day - previous).days, amount) for (previous, _), (day, amount) in pairwise(dated)
    ]

    def balance(factor: Decimal) -> tuple[Decimal, bool]:
        value = dated[0][1]
        funded = True
        for gap, amount in intervals:
            # A non-positive investor balance before every flow certifies a unique root.
            if value > 0:
                funded = False
            value = value * factor**gap + amount
        return value, funded

    with localcontext() as context:
        context.prec = 40
        factor = ONE
        if balance(ONE)[0] != 0:
            high = MAX_GROWTH ** (ONE / days)
            low = ONE / high
            if balance(low)[0] < 0 or balance(high)[0] > 0:
                return ReturnRate(reason=UNRELIABLE)
            for _ in range(112):
                mid = (low + high) / 2
                if balance(mid)[0] > 0:
                    low = mid
                else:
                    high = mid
            factor = high
        residual, funded = balance(factor)
        scale = sum(abs(amount) for _, amount in dated)
        if not funded or abs(residual) > scale * Decimal("1e-18"):
            return ReturnRate(reason=UNRELIABLE)
        return _rate(factor**days, days)


def _time_weighted(opening: Decimal, points: list[PortfolioValuePoint], days: int) -> ReturnRate:
    growth = ONE
    previous = opening
    for point in points:
        net = point.deposits - point.withdrawals
        if not net and point is not points[-1]:
            continue
        if point.total is None or point.stale:
            return ReturnRate(
                reason="Time weighting needs a current valuation on each transfer date."
            )
        # Link closes immediately before each net transfer. Initial funding supplies the base.
        if previous:
            change = (point.total - net) / previous
        elif net > 0:
            change = point.total / net
        elif not point.total and not net:
            continue
        else:
            return ReturnRate(reason="A transfer period has no opening capital.")
        if change < 0 or growth * change > MAX_GROWTH:
            return ReturnRate(reason="A transfer period has an unreliable return.")
        growth *= change
        previous = point.total
    return _rate(growth, days)


def compare_returns(
    history: PortfolioValueHistory, opening_date: date | None, opening_stale: bool
) -> PortfolioReturns:
    opening, closing = history.opening_value, history.points[-1]
    if (
        history.cash_incomplete_from
        or opening is None
        or closing.total is None
        or opening_stale
        or closing.stale
    ):
        issue = ReturnRate(reason=FUNDING if history.cash_incomplete_from else BOUNDARIES)
        return PortfolioReturns(money_weighted=issue, time_weighted=issue)

    flows = []
    if opening and opening_date:
        flows.append(InvestorFlow(date=opening_date, kind="opening", amount=-opening))
    for point in history.points:
        if point.deposits:
            flows.append(InvestorFlow(date=point.date, kind="deposit", amount=-point.deposits))
        if point.withdrawals:
            flows.append(InvestorFlow(date=point.date, kind="withdrawal", amount=point.withdrawals))
    if closing.total:
        flows.append(InvestorFlow(date=closing.date, kind="closing", amount=closing.total))
    dated = _net_flows((f.date, f.amount) for f in flows)
    start = dated[0][0] if dated else None
    end = dated[-1][0] if dated else None
    days = (end - start).days if start and end else 0
    return PortfolioReturns(
        start_date=start,
        end_date=end,
        money_weighted=_solve(dated),
        time_weighted=_time_weighted(opening, history.points, days)
        if days
        else ReturnRate(reason=TOO_SHORT),
        flows=flows,
    )
