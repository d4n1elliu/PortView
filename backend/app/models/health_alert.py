from datetime import date, datetime
from decimal import Decimal
from uuid import UUID

from sqlalchemy import (
    ARRAY,
    JSON,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Numeric,
    String,
    false,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base
from app.models.common import CreatedAtMixin


class HealthAlertPreference(Base):
    __tablename__ = "health_alert_preferences"
    __table_args__ = (
        CheckConstraint("drawdown_limit_pct BETWEEN 0.01 AND 100", name="drawdown_limit_valid"),
    )

    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    drawdown_limit_pct: Mapped[Decimal] = mapped_column(Numeric(5, 2), server_default="10")
    email_kinds: Mapped[list[str]] = mapped_column(ARRAY(String(24)), server_default="{}")
    checked_on: Mapped[date | None]


class PortfolioAlert(CreatedAtMixin, Base):
    __tablename__ = "portfolio_alerts"
    __table_args__ = (
        Index("ix_portfolio_alerts_history", "user_id", "id"),
        Index(
            "uq_portfolio_alerts_active",
            "user_id",
            "alert_key",
            unique=True,
            postgresql_where=text("resolved_on IS NULL"),
        ),
        Index(
            "ix_portfolio_alerts_due",
            "next_attempt_at",
            postgresql_where=text("email_status = 'pending'"),
        ),
        CheckConstraint(
            "opened_on <= last_seen_on AND (resolved_on IS NULL OR last_seen_on <= resolved_on)",
            name="dates_valid",
        ),
        CheckConstraint(
            "email_status IN ('off', 'pending', 'sent', 'failed', 'cancelled')",
            name="email_status_valid",
        ),
        CheckConstraint("attempts >= 0", name="attempts_valid"),
        CheckConstraint(
            "email_status != 'pending' OR (batch_id IS NOT NULL AND resolved_on IS NULL "
            "AND next_attempt_at IS NOT NULL)",
            name="pending_valid",
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("health_alert_preferences.user_id", ondelete="CASCADE")
    )
    alert_key: Mapped[str] = mapped_column(String(96))
    details: Mapped[dict] = mapped_column(JSON)
    opened_on: Mapped[date]
    last_seen_on: Mapped[date]
    resolved_on: Mapped[date | None]
    is_read: Mapped[bool] = mapped_column(server_default=false())
    awaiting_data: Mapped[bool] = mapped_column(server_default=false())
    email_status: Mapped[str] = mapped_column(String(12), server_default="off")
    batch_id: Mapped[UUID | None]
    attempts: Mapped[int] = mapped_column(server_default="0")
    next_attempt_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
