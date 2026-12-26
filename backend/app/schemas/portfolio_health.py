from datetime import date
from decimal import Decimal
from typing import Annotated, Literal

from pydantic import BaseModel, Field


class PriceAlert(BaseModel):
    kind: Literal["missing_price", "stale_price"]
    currency: str
    ticker: str
    price_date: date | None


class ShortfallAlert(BaseModel):
    kind: Literal["cash_shortfall"] = "cash_shortfall"
    currency: str
    first_shortfall_on: date


class OversoldAlert(BaseModel):
    kind: Literal["oversold"] = "oversold"
    currency: str
    ticker: str
    units: Decimal


class DriftAlert(BaseModel):
    kind: Literal["drift"] = "drift"
    currency: str
    ticker: str | None
    drift_pp: Decimal
    target_pct: Decimal
    limit_pp: Decimal


class ConcentrationAlert(BaseModel):
    kind: Literal["concentration"] = "concentration"
    currency: str
    ticker: str
    weight_pct: Decimal
    limit_pct: Decimal


class CurrentDrawdown(BaseModel):
    as_of: date
    peak_date: date
    decline_pct: Decimal


HealthAlert = Annotated[
    PriceAlert | ShortfallAlert | OversoldAlert | DriftAlert | ConcentrationAlert,
    Field(discriminator="kind"),
]


class PortfolioHealth(BaseModel):
    as_of: date
    has_activity: bool
    alerts: list[HealthAlert] = []
    unavailable: list[str] = []
    drawdown: CurrentDrawdown | None = None
