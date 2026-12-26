from datetime import date, datetime
from decimal import Decimal
from enum import StrEnum

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, String, text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base
from app.models.common import CASH_AMOUNT, CreatedAtMixin, one_of
from app.models.user import User


class TransferKind(StrEnum):
    DEPOSIT = "deposit"
    WITHDRAWAL = "withdrawal"


class CashTransfer(CreatedAtMixin, Base):
    __tablename__ = "cash_transfers"
    __table_args__ = (
        CheckConstraint("amount > 0", name="amount_positive"),
        CheckConstraint(one_of("kind", TransferKind), name="kind_valid"),
        CheckConstraint("currency ~ '^[A-Z]{3}$'", name="currency_valid"),
        Index(
            "uq_active_cash_transfer",
            "currency",
            "effective_date",
            "kind",
            "amount",
            "reference",
            unique=True,
            postgresql_where=text("voided_at IS NULL"),
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    effective_date: Mapped[date]
    kind: Mapped[str] = mapped_column(String(16))
    currency: Mapped[str] = mapped_column(String(3))
    amount: Mapped[Decimal] = mapped_column(CASH_AMOUNT)
    reference: Mapped[str] = mapped_column(String(100))
    recorded_by_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    recorded_by: Mapped[User] = relationship()
    voided_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
