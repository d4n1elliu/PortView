from __future__ import annotations

import datetime
from decimal import Decimal
from typing import TYPE_CHECKING

from pydantic import BaseModel

from app.schemas.common import CENTS, FRACTION_PLACES, round_decimal, round_optional
from app.schemas.portfolio_history import PriceCoverage

if TYPE_CHECKING:
    from app.services.portfolio_performance import Performance
    from app.services.total_return import TotalReturn


class PeriodReturnRead(PriceCoverage):
    # One of 1m, 3m, ytd, 1y and inception.
    period: str
    # A fraction. None when the history starts after the period does.
    portfolio_return: Decimal | None
    # The date the return is measured from. None when there is no return.
    start_date: datetime.date | None
    benchmark_return: Decimal | None


class GrowthPointRead(BaseModel):
    date: datetime.date
    # What 1 invested at the start is worth at the end of this date.
    portfolio: Decimal
    benchmark: Decimal | None


class PerformanceRead(BaseModel):
    """The time-weighted return of the portfolio.

    Decimals are sent as JSON strings to keep precision, rounded to six
    decimal places.
    """

    # The latest priced date, or None when there is no history.
    as_of: datetime.date | None
    benchmark: str | None
    periods: list[PeriodReturnRead]
    growth: list[GrowthPointRead]

    @classmethod
    def from_performance(cls, performance: Performance) -> PerformanceRead:
        return cls(
            as_of=performance.as_of,
            benchmark=performance.benchmark,
            periods=[
                PeriodReturnRead(
                    period=period.period,
                    portfolio_return=round_optional(period.portfolio_return, FRACTION_PLACES),
                    start_date=period.start,
                    benchmark_return=round_optional(period.benchmark_return, FRACTION_PLACES),
                    unpriced=period.unpriced,
                    carried_forward=period.carried_forward,
                )
                for period in performance.periods
            ],
            growth=[
                GrowthPointRead(
                    date=point.as_of,
                    portfolio=round_decimal(point.growth, FRACTION_PLACES),
                    benchmark=round_optional(point.benchmark, FRACTION_PLACES),
                )
                for point in performance.growth
            ],
        )


class AttributionRead(BaseModel):
    price_return: Decimal
    income_contribution: Decimal
    cash_income: Decimal


class TotalReturnRead(PerformanceRead):
    currency: str | None
    attribution: dict[str, AttributionRead]
    pending_income: Decimal
    excluded_income: Decimal

    @classmethod
    def from_total(cls, result: TotalReturn):
        return cls(
            **PerformanceRead.from_performance(result.performance).model_dump(),
            attribution={
                name: AttributionRead(
                    price_return=round_decimal(detail.price_return, FRACTION_PLACES),
                    income_contribution=round_decimal(detail.income_contribution, FRACTION_PLACES),
                    cash_income=round_decimal(detail.cash_income, CENTS),
                )
                for name, detail in result.attribution.items()
            },
            currency=result.currency,
            pending_income=round_decimal(result.pending_income, CENTS),
            excluded_income=round_decimal(result.excluded_income, CENTS),
        )
