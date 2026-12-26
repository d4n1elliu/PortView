from datetime import date
from decimal import Decimal

from pydantic import BaseModel

from app.schemas.portfolio_risk import RiskPeriod


class PortfolioValuePoint(BaseModel):
    date: date
    holdings: Decimal | None
    cash: Decimal | None
    total: Decimal | None
    deposits: Decimal
    withdrawals: Decimal
    net_deposits: Decimal
    stale: bool


class PortfolioValueHistory(BaseModel):
    currency: str
    period: RiskPeriod
    as_of: date
    opening_value: Decimal | None = None
    deposits: Decimal = Decimal("0.00")
    withdrawals: Decimal = Decimal("0.00")
    investment_change: Decimal | None = None
    cash_incomplete_from: date | None = None
    points: list[PortfolioValuePoint] = []
