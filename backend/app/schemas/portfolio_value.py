from datetime import date
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel

from app.schemas.portfolio_risk import RiskPeriod


class InvestorFlow(BaseModel):
    date: date
    kind: Literal["opening", "deposit", "withdrawal", "closing"]
    amount: Decimal


class ReturnRate(BaseModel):
    period_return: Decimal | None = None
    annualised: Decimal | None = None
    reason: str | None = None


class PortfolioReturns(BaseModel):
    start_date: date | None = None
    end_date: date | None = None
    money_weighted: ReturnRate
    time_weighted: ReturnRate
    flows: list[InvestorFlow] = []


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
    returns: PortfolioReturns | None = None
