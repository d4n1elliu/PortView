from decimal import Decimal

from sqlalchemy import ARRAY, CheckConstraint, ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base
from app.models.common import UNIT_PRICE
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
