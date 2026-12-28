from datetime import date, datetime
from decimal import Decimal
from typing import Self

from pydantic import BaseModel, computed_field

from app.domain.trades import TradeSide
from app.models import Trade
from app.schemas.common import CENTS, Page, round_decimal


class TradeRead(BaseModel):
    """A trade with details of its security.

    Decimals are sent as JSON strings such as "45.250000" to keep precision.
    """

    revision: int
    voided_at: datetime | None
    id: int
    trade_date: date
    ticker: str
    security_name: str
    currency: str
    side: TradeSide
    quantity: Decimal
    price: Decimal
    fees: Decimal
    created_at: datetime

    @classmethod
    def from_trade(cls, trade: Trade) -> Self:
        """Build the response from a Trade whose security has been loaded."""
        return cls(
            revision=trade.revision,
            voided_at=trade.voided_at,
            id=trade.id,
            trade_date=trade.trade_date,
            ticker=trade.security.ticker,
            security_name=trade.security.name,
            currency=trade.security.currency,
            side=TradeSide(trade.side),
            quantity=trade.quantity,
            price=trade.price,
            fees=trade.fees,
            created_at=trade.created_at,
        )


class TradeRecord(TradeRead):
    @computed_field
    @property
    def gross(self) -> Decimal:
        return round_decimal(self.quantity * self.price, CENTS)


class TradeActivity(BaseModel):
    currency: str
    securities: int
    first_date: date
    last_date: date
    buys: int
    sells: int
    purchases: Decimal
    sales: Decimal
    fees: Decimal


class TradePage(Page[TradeRecord]):
    activity: list[TradeActivity]
