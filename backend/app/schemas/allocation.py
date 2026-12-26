from datetime import date, datetime
from decimal import Decimal
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, PlainSerializer

from app.services.price_quality import PriceStatus

UnitValue = Annotated[
    Decimal, PlainSerializer(lambda v: f"{v:.6f}", return_type=str, when_used="json")
]
Limit = Annotated[Decimal, Field(gt=0, le=100, max_digits=5, decimal_places=2)]


class Target(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")
    ticker: str = Field(min_length=1, max_length=12)
    percent: Decimal = Field(ge=0, le=100, max_digits=5, decimal_places=2)


class PlanInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    currency: str = Field(pattern="^[A-Z]{3}$")
    revision: int = Field(ge=0, strict=True)
    targets: list[Target]
    drift_limit_pp: Limit
    concentration_limit_pct: Limit


class AllocationRow(BaseModel):
    ticker: str | None
    sector: str | None = None
    quantity: UnitValue | None = None
    price: UnitValue | None = None
    price_date: date | None = None
    price_status: PriceStatus | None = None
    value: Decimal | None
    weight_pct: Decimal | None = None
    target_pct: Decimal | None
    drift_pp: Decimal | None = None
    outside_limit: bool = False
    concentrated: bool = False


class SimulatedTrade(BaseModel):
    ticker: str
    side: Literal["BUY", "SELL"]
    units: UnitValue
    price: UnitValue
    amount: Decimal
    projected_value: Decimal
    projected_pct: Decimal


class Simulation(BaseModel):
    trades: list[SimulatedTrade]
    purchases: Decimal
    sales: Decimal
    projected_cash: Decimal
    cash_reserve: Decimal
    projected_cash_pct: Decimal


class AllocationReport(BaseModel):
    as_of: date
    currencies: list[str]
    tickers: list[str]
    plan: PlanInput
    saved_by: str | None
    saved_at: datetime | None
    total_value: Decimal | None
    rows: list[AllocationRow]
    warnings: list[str]
    simulation: Simulation | None
