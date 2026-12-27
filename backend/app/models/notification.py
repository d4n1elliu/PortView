from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


class NotificationMute(Base):
    __tablename__ = "notification_mutes"
    __table_args__ = (
        CheckConstraint("category IN ('health', 'watchlist', 'reports')", name="category_valid"),
    )

    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    category: Mapped[str] = mapped_column(String(12), primary_key=True)
    muted_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
