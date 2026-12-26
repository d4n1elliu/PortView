from datetime import date, datetime
from decimal import Decimal
from enum import StrEnum

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, String, text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base
from app.models.common import CASH_AMOUNT, CreatedAtMixin, one_of
from app.models.security import Security
from app.models.user import User


class IncomeKind(StrEnum):
    DIVIDEND = "dividend"
    DISTRIBUTION = "distribution"


class IncomePayment(CreatedAtMixin, Base):
    __tablename__ = "income_payments"
    __table_args__ = (
        CheckConstraint("amount > 0", name="amount_positive"),
        CheckConstraint(one_of("kind", IncomeKind), name="kind_valid"),
        Index(
            "uq_active_income_payment",
            "security_id",
            "paid_on",
            "kind",
            "amount",
            unique=True,
            postgresql_where=text("voided_at IS NULL"),
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    security_id: Mapped[int] = mapped_column(ForeignKey("securities.id"))
    security: Mapped[Security] = relationship()
    paid_on: Mapped[date]
    kind: Mapped[str] = mapped_column(String(16))
    amount: Mapped[Decimal] = mapped_column(CASH_AMOUNT)
    recorded_by_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    recorded_by: Mapped[User] = relationship()
    voided_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
