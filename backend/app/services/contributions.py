from collections import defaultdict
from collections.abc import Sequence
from decimal import Decimal

from sqlalchemy.orm import Session

from app.schemas.common import CENTS, FRACTION_PLACES, round_decimal
from app.schemas.contributions import Contribution, ContributionReport, HoldingContribution
from app.schemas.portfolio_risk import ReturnBasis, RiskPeriod
from app.services.ledger_errors import InvalidEntry
from app.services.market_time import market_today
from app.services.portfolio_history import DailyValuation, daily_valuations
from app.services.portfolio_performance import (
    ONE,
    SINCE_INCEPTION,
    GrowthPoint,
    build_growth,
    period_start,
    return_since,
)
from app.services.positions import ZERO
from app.services.prices import list_prices_of_traded_securities
from app.services.splits import active_splits
from app.services.total_return import MatchedIncome, match_income
from app.services.trades import list_trades_oldest_first


def list_contributions(db: Session, basis: ReturnBasis, period: RiskPeriod) -> ContributionReport:
    today = market_today()
    trades = list_trades_oldest_first(db, up_to=today)
    currencies = {t.security.currency for t in trades}
    if len(currencies) > 1:
        raise InvalidEntry("Return contributions require a single portfolio currency.")
    prices = list_prices_of_traded_securities(db)
    days = list(daily_valuations(trades, prices, active_splits(db)))
    points = [day.point for day in days]
    income = match_income(db, today, prices, points) if basis == "total" else MatchedIncome({})
    growth = build_growth(points, income=income.totals)
    report = ContributionReport(
        basis=basis,
        period=period,
        currency=next(iter(currencies), None),
        as_of=points[-1].as_of if points else None,
        start_date=None,
        portfolio_return=None,
    )
    if not growth:
        return report
    result, start, _ = return_since(growth, period_start(period, growth[-1].as_of))
    if start is None or result is None:
        return report
    report.start_date = start
    report.portfolio_return = round_decimal(result, FRACTION_PLACES)
    start_index = next(i for i, day in enumerate(points) if day.as_of == start)
    report.unpriced = sorted({t for day in days[start_index:] for t in day.unpriced})
    report.carried_forward = sorted({t for day in days[start_index:] for t in day.carried})
    first = 0 if period == SINCE_INCEPTION else start_index + 1
    contributions, payments = _link(days, growth, income, first)
    sectors = {t.security.ticker: t.security.sector for t in trades}
    sector_totals = defaultdict(Decimal)
    sector_income = defaultdict(Decimal)
    for ticker, amount in contributions.items():
        sector = sectors[ticker]
        sector_totals[sector] += amount
        sector_income[sector] += payments[ticker]
        report.holdings.append(
            HoldingContribution(
                ticker=ticker,
                sector=sector,
                closed=ticker not in days[-1].values and ticker not in days[-1].unpriced,
                contribution=round_decimal(amount, FRACTION_PLACES),
                cash_income=round_decimal(payments[ticker], CENTS) if basis == "total" else None,
            )
        )
    report.sectors = [
        Contribution(
            sector=sector,
            contribution=round_decimal(amount, FRACTION_PLACES),
            cash_income=round_decimal(sector_income[sector], CENTS) if basis == "total" else None,
        )
        for sector, amount in sector_totals.items()
    ]
    report.holdings.sort(key=lambda row: (-row.contribution, row.ticker))
    report.sectors.sort(key=lambda row: (-row.contribution, row.sector))
    return report


def _link(
    days: Sequence[DailyValuation], growth: Sequence[GrowthPoint], income: MatchedIncome, first: int
) -> tuple[dict[str, Decimal], dict[str, Decimal]]:
    contributions = defaultdict(Decimal)
    payments = defaultdict(Decimal)
    opening = growth[first - 1].growth if first else ONE
    for i in range(first, len(days)):
        day, step = days[i], growth[i]
        received = income.by_day.get(step.as_of, {})
        prior = days[i - 1].values if i else {}
        tickers = day.values.keys() | prior.keys() | day.flows.keys() | received.keys()
        # Link each day's gain using growth through the previous close, rebased to this period.
        growth_before = growth[i - 1].growth if i else ONE
        scale = growth_before / opening / step.capital if step.capital else ZERO
        for ticker in tickers:
            cash = received.get(ticker, ZERO)
            payments[ticker] += cash
            gain = cash
            if not step.income_only:
                gain += (
                    day.values.get(ticker, ZERO)
                    - prior.get(ticker, ZERO)
                    - day.flows.get(ticker, ZERO)
                )
            contributions[ticker] += gain * scale
    return contributions, payments
