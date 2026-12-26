from __future__ import annotations

from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import DateTime, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base
from app.models.common import CreatedAtMixin

if TYPE_CHECKING:
    from app.models.price import Price
    from app.models.trade import Trade

DEFAULT_CURRENCY = "AUD"


class Security(CreatedAtMixin, Base):
    __tablename__ = "securities"

    id: Mapped[int] = mapped_column(primary_key=True)
    revision: Mapped[int] = mapped_column(server_default="1")
    archived_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    ticker: Mapped[str] = mapped_column(String(12), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(200))
    sector: Mapped[str] = mapped_column(String(100))
    asset_class: Mapped[str] = mapped_column(String(50))
    currency: Mapped[str] = mapped_column(
        String(3), default=DEFAULT_CURRENCY, server_default=DEFAULT_CURRENCY
    )

    trades: Mapped[list[Trade]] = relationship(back_populates="security")
    prices: Mapped[list[Price]] = relationship(back_populates="security")

    def __repr__(self) -> str:
        return f"<Security {self.ticker}>"
