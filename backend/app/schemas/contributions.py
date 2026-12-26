from datetime import date
from decimal import Decimal

from pydantic import BaseModel

from app.schemas.portfolio_risk import ReturnBasis, RiskPeriod


class Contribution(BaseModel):
    sector: str
    contribution: Decimal  # A fraction of portfolio capital, so 0.01 adds one percentage point.
    cash_income: Decimal | None


class HoldingContribution(Contribution):
    ticker: str
    closed: bool


class ContributionReport(BaseModel):
    basis: ReturnBasis
    period: RiskPeriod
    currency: str | None
    start_date: date | None
    as_of: date | None
    portfolio_return: Decimal | None
    holdings: list[HoldingContribution] = []
    sectors: list[Contribution] = []
    unpriced: list[str] = []
    carried_forward: list[str] = []
