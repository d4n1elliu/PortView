from datetime import date, datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict

ReportFrequency = Literal["weekly", "monthly"]


class ReportPreference(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    frequency: ReportFrequency
    enabled: bool


class DeliverySchedule(BaseModel):
    next_attempt_at: datetime
    last_sent_at: datetime | None


class ReportSettings(BaseModel):
    available: bool
    timezone: str
    weekly: DeliverySchedule | None = None
    monthly: DeliverySchedule | None = None


class ReportSection(BaseModel):
    currency: str
    opening: Decimal | None
    closing: Decimal | None
    holdings: Decimal | None
    cash: Decimal | None
    deposits: Decimal
    withdrawals: Decimal
    income: Decimal
    pnl: Decimal | None
    warnings: list[str]
    highlights: list[str]
    performance: list[str]
    allocation: list[str]


class ReportPreview(BaseModel):
    frequency: ReportFrequency
    date_from: date
    date_to: date
    latest_end: date
    sections: list[ReportSection]
