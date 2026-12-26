from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict


class ReportPreference(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    frequency: Literal["weekly", "monthly"]
    enabled: bool


class DeliverySchedule(BaseModel):
    next_attempt_at: datetime
    last_sent_at: datetime | None


class ReportSettings(BaseModel):
    available: bool
    timezone: str
    weekly: DeliverySchedule | None = None
    monthly: DeliverySchedule | None = None
