from datetime import date
from decimal import Decimal

from pydantic import BaseModel

from app.services.price_quality import PriceStatus


class PositionMark(BaseModel):
    quantity: Decimal
    price: Decimal | None = None
    price_date: date | None = None
    price_status: PriceStatus | None = None
    value: Decimal | None


class StatementPosition(BaseModel):
    ticker: str
    name: str
    sector: str
    opening: PositionMark
    closing: PositionMark
    trade_cash: Decimal | None
    income: Decimal
    pnl: Decimal | None
    oversold: bool


class StatementBalance(BaseModel):
    as_of: date
    holdings: Decimal | None
    cash: Decimal | None
    total: Decimal | None


class Statement(BaseModel):
    date_from: date
    date_to: date
    currency: str
    market_date: date
    currencies: list[str]
    opening: StatementBalance
    closing: StatementBalance
    deposits: Decimal
    withdrawals: Decimal
    purchases: Decimal
    sales: Decimal | None
    income: Decimal
    pnl: Decimal | None
    first_shortfall_on: date | None
    positions: list[StatementPosition]
    has_history: bool


class StatementPreview(Statement):
    version: str
