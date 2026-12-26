from datetime import date, datetime
from decimal import Decimal
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field

from app.models import StockSplit

Units = Annotated[int, Field(strict=True, ge=1, le=1_000_000)]


class SplitInput(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")
    ticker: str = Field(min_length=1, max_length=12)
    effective_date: date
    new_units: Units
    old_units: Units
    legacy_adjusted_from: date | Literal["all"] | None = None


class ConfirmSplit(SplitInput):
    review: str = Field(min_length=64, max_length=64)


class ReverseSplit(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")
    reason: str = Field(min_length=1, max_length=500)


class SplitPreview(BaseModel):
    currency: str
    units_before: Decimal
    units_after: Decimal
    average_cost_before: Decimal | None
    average_cost_after: Decimal | None
    cost_basis: Decimal
    legacy_prices: int
    review: str


class SplitRead(SplitInput):
    id: int
    recorded_by: str
    created_at: datetime
    reversed_by: str | None
    reversed_at: datetime | None
    reversal_reason: str | None

    @classmethod
    def from_split(cls, split: StockSplit):
        cutoff = split.legacy_adjusted_from
        return cls(
            id=split.id,
            ticker=split.security.ticker,
            effective_date=split.effective_date,
            new_units=split.new_units,
            old_units=split.old_units,
            legacy_adjusted_from="all" if cutoff == date.min else cutoff,
            recorded_by=split.recorded_by.name,
            created_at=split.created_at,
            reversed_by=split.reversed_by.name if split.reversed_by else None,
            reversed_at=split.reversed_at,
            reversal_reason=split.reversal_reason,
        )
