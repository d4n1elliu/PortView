import datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.domain.pricing import ASX_SUFFIX, DailyClose, PriceStatus
from app.domain.trades import TradeSide
from app.schemas.ledger import Change


class SecurityDetails(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    name: str = Field(min_length=1, max_length=200)
    sector: str = Field(min_length=1, max_length=100)
    asset_class: str = Field(min_length=1, max_length=50)

    @field_validator("name", "sector", "asset_class")
    @classmethod
    def single_line(cls, value: str) -> str:
        if not value.isprintable():
            raise ValueError("Use a single line of text.")
        return " ".join(value.split())


class NewSecurity(SecurityDetails):
    ticker: str = Field(pattern=r"^[A-Za-z0-9]{1,12}(?:\.[Aa][Xx])?$")
    currency: Literal["AUD"] = "AUD"

    @field_validator("ticker")
    @classmethod
    def asx_code(cls, value: str) -> str:
        return value.upper().removesuffix(ASX_SUFFIX)


class EditSecurity(SecurityDetails, Change):
    pass


class SecurityRead(BaseModel):
    """A security as returned by the API."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    ticker: str
    name: str
    sector: str
    asset_class: str
    currency: str


class CatalogueEntry(SecurityRead):
    revision: int
    archived_at: datetime.datetime | None
    close: Decimal | None
    price_date: datetime.date | None
    price_status: PriceStatus
    benchmark: bool


class PriceRead(BaseModel):
    """The closing price of a security on one day. Sent as a JSON string to keep precision."""

    date: datetime.date
    close: Decimal

    @classmethod
    def from_price(cls, price: DailyClose) -> "PriceRead":
        return cls(date=price.price_date, close=price.close)


class TradeMarker(BaseModel):
    """Active executions on one date and side, in their original units."""

    trade_date: datetime.date
    side: TradeSide
    count: int
    quantity: Decimal
    min_price: Decimal
    max_price: Decimal


class SecurityHistory(BaseModel):
    prices: list[PriceRead]
    events: list[TradeMarker]
    price_status: PriceStatus
    previous_price_date: datetime.date | None
    day_change: Decimal | None
