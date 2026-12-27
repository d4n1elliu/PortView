from uuid import UUID

from sqlalchemy import CheckConstraint, ForeignKey, String, UniqueConstraint, func
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


class SavedView(Base):
    __tablename__ = "saved_views"
    __table_args__ = (
        UniqueConstraint("user_id", "name_key"),
        CheckConstraint("revision > 0", name="positive_revision"),
        CheckConstraint(
            "coalesce(settings->>'page', '') IN ('holdings', 'trades')", name="page_valid"
        ),
    )

    id: Mapped[UUID] = mapped_column(primary_key=True, server_default=func.gen_random_uuid())
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    name: Mapped[str] = mapped_column(String(60))
    name_key: Mapped[str] = mapped_column(String(180))
    settings: Mapped[dict] = mapped_column(JSONB)
    revision: Mapped[int] = mapped_column(server_default="1")
