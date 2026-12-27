from datetime import date
from decimal import Decimal
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.schemas.common import Page
from app.schemas.portfolio_health import CurrentDrawdown, HealthAlert, PortfolioHealth

AlertKind = Literal[
    "missing_price",
    "stale_price",
    "cash_shortfall",
    "oversold",
    "drift",
    "concentration",
    "drawdown",
]
AlertStatus = Literal["active", "resolved"]
DrawdownLimit = Annotated[Decimal, Field(ge=Decimal("0.01"), le=100, decimal_places=2)]


class HealthPreferenceChange(BaseModel):
    model_config = ConfigDict(extra="forbid")

    drawdown_limit_pct: DrawdownLimit | None = None
    email_kinds: list[AlertKind] | None = Field(default=None, max_length=7)

    @model_validator(mode="after")
    def validate_change(self):
        if not self.model_fields_set or any(
            getattr(self, key) is None for key in self.model_fields_set
        ):
            raise ValueError("Provide a drawdown limit or a list of email alerts.")
        if self.email_kinds and len(set(self.email_kinds)) != len(self.email_kinds):
            raise ValueError("Choose each email alert only once.")
        return self


class HealthPreferences(BaseModel):
    can_manage: bool
    email_available: bool
    drawdown_limit_pct: Decimal
    email_kinds: list[AlertKind]


class HealthOverview(PortfolioHealth):
    model_config = ConfigDict(json_schema_serialization_defaults_required=True)

    preferences: HealthPreferences


class DrawdownAlert(CurrentDrawdown):
    kind: Literal["drawdown"] = "drawdown"
    limit_pct: Decimal


HealthDetails = Annotated[HealthAlert | DrawdownAlert, Field(discriminator="kind")]


class HealthAlertRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    details: HealthDetails
    opened_on: date
    last_seen_on: date
    resolved_on: date | None
    awaiting_data: bool
    email_status: Literal["off", "pending", "sent", "failed", "cancelled"]


class HealthAlertPage(Page[HealthAlertRead]):
    available: bool
    checked_on: date | None
    active: int
