from datetime import datetime
from enum import StrEnum

from sqlalchemy import DateTime, Numeric, func
from sqlalchemy.orm import Mapped, mapped_column

# Use exact decimals for fractional units and sub-cent prices.
QUANTITY = Numeric(18, 6)
UNIT_PRICE = Numeric(18, 6)
CASH_AMOUNT = Numeric(18, 2)


def one_of(column: str, values: type[StrEnum]) -> str:
    """Enum changes require a migration to update the check constraint."""
    return "{} IN ({})".format(column, ", ".join(f"'{value.value}'" for value in values))


class CreatedAtMixin:
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
