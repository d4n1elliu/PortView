from datetime import date, datetime

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, String, text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base
from app.models.common import CreatedAtMixin
from app.models.security import Security
from app.models.user import User
from app.portfolio_scope import PortfolioRecord


class StockSplit(PortfolioRecord, CreatedAtMixin, Base):
    __tablename__ = "stock_splits"
    __table_args__ = (
        CheckConstraint("new_units > 0 AND old_units > 0 AND new_units <> old_units", name="ratio"),
        CheckConstraint("legacy_adjusted_from < effective_date", name="legacy_cutoff"),
        Index(
            "uq_active_split_date",
            "portfolio_owner_id",
            "security_id",
            "effective_date",
            unique=True,
            postgresql_nulls_not_distinct=True,
            postgresql_where=text("reversed_at IS NULL"),
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    security_id: Mapped[int] = mapped_column(ForeignKey("securities.id"))
    security: Mapped[Security] = relationship()
    effective_date: Mapped[date]
    new_units: Mapped[int]
    old_units: Mapped[int]
    legacy_adjusted_from: Mapped[date | None]
    recorded_by_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    recorded_by: Mapped[User] = relationship(foreign_keys=[recorded_by_id])
    reversed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    reversed_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    reversed_by: Mapped[User | None] = relationship(foreign_keys=[reversed_by_id])
    reversal_reason: Mapped[str | None] = mapped_column(String(500))
