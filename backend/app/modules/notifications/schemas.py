from datetime import date, datetime
from decimal import Decimal
from typing import Annotated, Literal

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, StrictBool

from app.models import ActivityKind, AuthMethod, DeliveryStatus
from app.modules.health_alerts.schemas import HealthDetails
from app.schemas.common import Page
from app.schemas.report import ReportFrequency

Category = Literal["health", "watchlist", "reports", "security"]


class HealthNotification(BaseModel):
    category: Literal["health"]
    details: HealthDetails
    resolved_on: date | None
    awaiting_data: bool


class WatchlistNotification(BaseModel):
    category: Literal["watchlist"]
    ticker: str
    price_date: date
    currency: str
    close: Decimal
    target_price: Decimal
    direction: Literal["at_or_above", "at_or_below"]


class ReportNotification(BaseModel):
    category: Literal["reports"]
    frequency: ReportFrequency
    date_from: date
    date_to: date
    status: DeliveryStatus


class SecurityNotification(BaseModel):
    category: Literal["security"]
    kind: ActivityKind
    method: AuthMethod | None
    client_label: str
    sessions_ended: int
    new_browser: bool


class Notification(BaseModel):
    id: str
    occurred_at: datetime | None
    is_read: bool
    event: Annotated[
        HealthNotification | WatchlistNotification | ReportNotification | SecurityNotification,
        Field(discriminator="category"),
    ]


class NotificationPage(Page[Notification]):
    unread: int
    as_of: datetime


class UnreadCount(BaseModel):
    unread: int


class ReadChange(BaseModel):
    model_config = ConfigDict(extra="forbid")
    is_read: StrictBool


class MarkAllRead(BaseModel):
    model_config = ConfigDict(extra="forbid")
    category: Category | None = None
    through: AwareDatetime
