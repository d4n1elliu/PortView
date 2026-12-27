from enum import StrEnum
from typing import Literal, Self
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator

PIN_LIMIT = 4


class DashboardChart(StrEnum):
    VALUE_HISTORY = "value_history"
    PERFORMANCE = "performance"
    HOLDINGS_HISTORY = "holdings_history"
    SECTOR_ALLOCATION = "sector_allocation"
    UNREALISED_PNL = "unrealised_pnl"


class DashboardView(BaseModel):
    id: UUID
    name: str
    page: Literal["holdings", "trades"]


class DashboardLayoutUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    revision: int = Field(ge=0, strict=True)
    charts: list[DashboardChart] = Field(max_length=len(DashboardChart))
    pinned_ids: list[UUID] = Field(max_length=PIN_LIMIT)

    @model_validator(mode="after")
    def unique_choices(self) -> Self:
        if len(set(self.charts)) != len(self.charts):
            raise ValueError("Select each chart only once.")
        if len(set(self.pinned_ids)) != len(self.pinned_ids):
            raise ValueError("Pin each view only once.")
        return self


class DashboardLayoutRead(DashboardLayoutUpdate):
    can_manage: bool
    welcome_dismissed: bool
    pin_limit: int
    views: list[DashboardView]
