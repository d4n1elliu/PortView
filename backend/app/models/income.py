from datetime import date, datetime
from decimal import Decimal
from enum import StrEnum

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, String, text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base
from app.models.common import CASH_AMOUNT, CreatedAtMixin, one_of
from app.models.security import Security
from app.models.user import User
from app.portfolio_scope import PortfolioRecord


class IncomeKind(StrEnum):
    DIVIDEND = "dividend"
    DISTRIBUTION = "distribution"


class IncomePayment(PortfolioRecord, CreatedAtMixin, Base):
    __tablename__ = "income_payments"
    __table_args__ = (
        CheckConstraint("amount > 0", name="amount_positive"),
        CheckConstraint(one_of("kind", IncomeKind), name="kind_valid"),
        CheckConstraint(
            "(import_batch_id IS NULL) = (import_row IS NULL) AND import_row >= 2",
            name="import_source",
        ),
        Index(
            "uq_income_import_row",
            "import_batch_id",
            "import_row",
            unique=True,
            postgresql_where=text("import_batch_id IS NOT NULL"),
        ),
        Index(
            "uq_active_income_payment",
            "portfolio_owner_id",
            "security_id",
            "paid_on",
            "kind",
            "amount",
            unique=True,
            postgresql_nulls_not_distinct=True,
            postgresql_where=text("voided_at IS NULL"),
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    import_batch_id: Mapped[int | None] = mapped_column(ForeignKey("import_batches.id"))
    import_row: Mapped[int | None]
    security_id: Mapped[int] = mapped_column(ForeignKey("securities.id"))
    security: Mapped[Security] = relationship()
    paid_on: Mapped[date]
    kind: Mapped[str] = mapped_column(String(16))
    amount: Mapped[Decimal] = mapped_column(CASH_AMOUNT)
    recorded_by_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    recorded_by: Mapped[User] = relationship(foreign_keys=[recorded_by_id])
    voided_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
