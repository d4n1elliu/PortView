from datetime import date
from decimal import Decimal
from typing import Annotated, Literal

from pydantic import BaseModel, Field


class CashShortfall(BaseModel):
    kind: Literal["cash_shortfall"]
    currency: str
    first_shortfall_on: date
    first_balance: Decimal
    lowest_on: date
    lowest_balance: Decimal
    current_balance: Decimal


class MissingDeposit(BaseModel):
    kind: Literal["missing_deposit"]
    currency: str
    first_trade_on: date


class OversoldTrade(BaseModel):
    kind: Literal["oversold"]
    currency: str
    ticker: str
    trade_id: int
    trade_date: date
    day_trade_number: int
    quantity: Decimal
    available: Decimal
    excess: Decimal
    affected_sales: int


class PriceIssue(BaseModel):
    kind: Literal["missing_price", "stale_price"]
    currency: str
    ticker: str
    name: str
    quantity: Decimal
    price_date: date | None


DataQualityIssue = Annotated[
    CashShortfall | MissingDeposit | OversoldTrade | PriceIssue,
    Field(discriminator="kind"),
]


class DataQualityReport(BaseModel):
    as_of: date
    currencies: list[str]
    trade_count: int
    open_positions: int
    issues: list[DataQualityIssue]
