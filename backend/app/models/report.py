from datetime import date, datetime
from enum import StrEnum

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, String, false
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base
from app.models.common import one_of


class ReportSubscription(Base):
    __tablename__ = "report_subscriptions"
    __table_args__ = (
        CheckConstraint("frequency IN ('weekly', 'monthly')", name="frequency_valid"),
        CheckConstraint("attempts >= 0", name="attempts_nonnegative"),
    )

    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    frequency: Mapped[str] = mapped_column(String(7), primary_key=True)
    scheduled_for: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    next_attempt_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    attempts: Mapped[int] = mapped_column(server_default="0")
    last_sent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class DeliveryStatus(StrEnum):
    SENT = "sent"
    RETRYING = "retrying"
    FAILED = "failed"
    CANCELLED = "cancelled"
    EXPIRED = "expired"
    EMPTY = "empty"
    INVALID = "invalid"


class ReportDelivery(Base):
    __tablename__ = "report_deliveries"
    __table_args__ = (
        CheckConstraint("frequency IN ('weekly', 'monthly')", name="frequency_valid"),
        CheckConstraint(one_of("status", DeliveryStatus), name="status_valid"),
        CheckConstraint("attempts >= 0", name="attempts_nonnegative"),
        CheckConstraint("date_from <= date_to", name="period_valid"),
        CheckConstraint("(status = 'retrying') = (next_retry_at IS NOT NULL)", name="retry_valid"),
    )

    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    date_to: Mapped[date] = mapped_column(primary_key=True)
    frequency: Mapped[str] = mapped_column(String(7), primary_key=True)
    date_from: Mapped[date]
    status: Mapped[str] = mapped_column(String(12))
    attempts: Mapped[int]
    is_read: Mapped[bool] = mapped_column(server_default=false())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    next_retry_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
