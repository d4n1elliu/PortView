from __future__ import annotations

import datetime
from decimal import Decimal
from typing import TYPE_CHECKING

from pydantic import BaseModel, Field

from app.schemas.common import CENTS, round_decimal

if TYPE_CHECKING:
    from app.services.portfolio_history import HistoryPoint


class PriceCoverage(BaseModel):
    """Only send tickers for gaps present in this valuation or selected period."""

    unpriced: tuple[str, ...] = Field(default_factory=tuple, exclude_if=lambda items: not items)
    carried_forward: tuple[str, ...] = Field(
        default_factory=tuple, exclude_if=lambda items: not items
    )


class PortfolioHistoryPoint(PriceCoverage):
    """The value of the open positions at the end of one date.

    Decimals are sent as JSON strings to keep precision. Money is rounded to
    cents. Unpriced positions are excluded. If no open position can be priced,
    the amounts are null rather than a zero balance.
    """

    date: datetime.date
    currency: str | None
    market_value: Decimal | None
    cost_basis: Decimal | None
    unrealised_pnl: Decimal | None

    @classmethod
    def from_point(cls, point: HistoryPoint) -> PortfolioHistoryPoint:
        missing = point.entirely_unpriced
        return cls(
            date=point.as_of,
            currency=point.currency,
            market_value=None if missing else round_decimal(point.market_value, CENTS),
            cost_basis=None if missing else round_decimal(point.cost_basis, CENTS),
            unrealised_pnl=None if missing else round_decimal(point.unrealised_pnl, CENTS),
            unpriced=point.unpriced,
            carried_forward=point.carried_forward,
        )
