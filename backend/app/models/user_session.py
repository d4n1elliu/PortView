from __future__ import annotations

from datetime import datetime
from typing import TYPE_CHECKING
from uuid import UUID

from sqlalchemy import DateTime, ForeignKey, String, false, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base
from app.models.common import CreatedAtMixin

if TYPE_CHECKING:
    from app.models.user import User


class UserSession(CreatedAtMixin, Base):
    __tablename__ = "user_sessions"

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    reference: Mapped[UUID] = mapped_column(unique=True, server_default=func.gen_random_uuid())
    client_label: Mapped[str] = mapped_column(String(48), server_default="Unknown browser")
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    ended_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    welcome_dismissed: Mapped[bool] = mapped_column(server_default=false())

    user: Mapped[User] = relationship()

    def is_active(self, now: datetime) -> bool:
        return self.ended_at is None and now < self.expires_at and self.user.is_active

    def __repr__(self) -> str:
        return f"<UserSession for user {self.user_id}>"
