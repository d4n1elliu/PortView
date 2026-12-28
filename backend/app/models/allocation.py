from decimal import Decimal

from sqlalchemy import JSON, CheckConstraint, ForeignKey, Numeric, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base
from app.models.common import CreatedAtMixin
from app.models.user import User
from app.portfolio_scope import PortfolioRecord


class AllocationPlan(PortfolioRecord, CreatedAtMixin, Base):
    __tablename__ = "allocation_plans"
    __table_args__ = (
        UniqueConstraint(
            "portfolio_owner_id",
            "currency",
            "revision",
            name="uq_allocation_revision",
            postgresql_nulls_not_distinct=True,
        ),
        CheckConstraint("revision > 0", name="positive_revision"),
        CheckConstraint("drift_limit_pp > 0 AND drift_limit_pp <= 100", name="drift_range"),
        CheckConstraint(
            "concentration_limit_pct > 0 AND concentration_limit_pct <= 100",
            name="concentration_range",
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    currency: Mapped[str] = mapped_column(String(3))
    revision: Mapped[int]
    targets: Mapped[dict[str, str]] = mapped_column(JSON)
    drift_limit_pp: Mapped[Decimal] = mapped_column(Numeric(5, 2))
    concentration_limit_pct: Mapped[Decimal] = mapped_column(Numeric(5, 2))
    recorded_by_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    recorded_by: Mapped[User] = relationship(foreign_keys=[recorded_by_id])
