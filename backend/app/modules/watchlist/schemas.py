from datetime import date
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, PositiveInt

from app.domain.pricing import PriceStatus
from app.schemas.common import Page


class PriceTarget(BaseModel):
    model_config = ConfigDict(extra="forbid")
    direction: Literal["at_or_above", "at_or_below"]
    price: Decimal = Field(gt=0, max_digits=18, decimal_places=6, allow_inf_nan=False)

    def reached(self, close: Decimal) -> bool:
        return close >= self.price if self.direction == "at_or_above" else close <= self.price


class WatchlistInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    target: PriceTarget | None


class WatchlistItem(BaseModel):
    model_config = ConfigDict(json_schema_serialization_defaults_required=True)

    ticker: str
    name: str
    currency: str
    close: Decimal | None
    price_date: date | None
    previous_price_date: date | None
    day_change: Decimal | None
    price_status: PriceStatus
    target: PriceTarget | None
    status: Literal["watching", "pending", "reached", "review", "unavailable"]
    move_to_target: Decimal | None = None


class PriceAlertRead(BaseModel):
    id: int
    ticker: str
    currency: str
    price_date: date
    close: Decimal
    target: PriceTarget
    is_read: bool


class AlertPage(Page[PriceAlertRead]):
    unread: int


class ReadAlerts(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    ids: list[PositiveInt] = Field(min_length=1, max_length=100)


class AlertEmailPreference(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    enabled: bool


class AlertEmailSettings(AlertEmailPreference):
    available: bool
