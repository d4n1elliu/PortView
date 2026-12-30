from datetime import date
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, Field

from app.schemas.portfolio_history import PriceCoverage

RiskPeriod = Literal["1m", "3m", "ytd", "1y", "inception"]
ReturnBasis = Literal["price", "total"]


class RiskMetrics(BaseModel):
    annualised_volatility: Decimal | None
    current_drawdown: Decimal
    current_peak_date: date
    current_drawdown_days: int
    max_drawdown: Decimal
    peak_date: date | None
    trough_date: date | None
    recovery_date: date | None
    recovery_days: int | None
    duration_days: int | None


class DrawdownPoint(BaseModel):
    as_of: date
    portfolio: Decimal
    benchmark: Decimal | None


class RiskReport(PriceCoverage):
    basis: ReturnBasis
    period: RiskPeriod
    start_date: date | None
    as_of: date | None
    observations: int = 0
    sparse_history: bool = False
    portfolio: RiskMetrics | None = None
    benchmark: RiskMetrics | None = None
    benchmark_ticker: str | None = None
    drawdowns: list[DrawdownPoint] = Field(default_factory=list)
