from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import (
    ARRAY,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    false,
    func,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base
from app.models.common import UNIT_PRICE, CreatedAtMixin
from app.models.security import Security


class WatchlistEntry(Base):
    __tablename__ = "watchlist_entries"
    __table_args__ = (
        CheckConstraint("(target_price IS NULL) = (direction IS NULL)", name="target_pair"),
        CheckConstraint("target_price > 0 AND target_price < 1000000000000", name="price_range"),
        CheckConstraint("direction IN ('at_or_above', 'at_or_below')", name="direction_valid"),
    )

    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    security_id: Mapped[int] = mapped_column(ForeignKey("securities.id"), primary_key=True)
    security: Mapped[Security] = relationship()
    target_price: Mapped[Decimal | None] = mapped_column(UNIT_PRICE)
    direction: Mapped[str | None] = mapped_column(String(12))
    split_ids: Mapped[list[int]] = mapped_column(ARRAY(Integer))
    checked_through: Mapped[date | None]
    was_reached: Mapped[bool] = mapped_column(server_default=false())


class PriceAlert(Base):
    __tablename__ = "price_alerts"
    __table_args__ = (
        Index("ix_price_alerts_user_id_id", "user_id", "id"),
        CheckConstraint("direction IN ('at_or_above', 'at_or_below')", name="direction_valid"),
        CheckConstraint("target_price > 0 AND close > 0", name="prices_positive"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    security_id: Mapped[int] = mapped_column(ForeignKey("securities.id"))
    created_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    price_date: Mapped[date]
    currency: Mapped[str] = mapped_column(String(3))
    direction: Mapped[str] = mapped_column(String(12))
    target_price: Mapped[Decimal] = mapped_column(UNIT_PRICE)
    close: Mapped[Decimal] = mapped_column(UNIT_PRICE)
    is_read: Mapped[bool] = mapped_column(server_default=false())


class PriceAlertEmail(CreatedAtMixin, Base):
    __tablename__ = "price_alert_emails"
    __table_args__ = (
        Index(
            "ix_price_alert_emails_due",
            "next_attempt_at",
            postgresql_where=text("status = 'pending'"),
        ),
        CheckConstraint(
            "status IN ('pending', 'sent', 'failed', 'cancelled')", name="status_valid"
        ),
        CheckConstraint("attempts >= 0", name="attempts_nonnegative"),
    )

    alert_id: Mapped[int] = mapped_column(
        ForeignKey("price_alerts.id", ondelete="CASCADE"), primary_key=True
    )
    alert: Mapped[PriceAlert] = relationship()
    status: Mapped[str] = mapped_column(String(10), server_default="pending")
    attempts: Mapped[int] = mapped_column(server_default="0")
    next_attempt_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    sent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
