from datetime import datetime
from uuid import UUID

from sqlalchemy import Boolean, CheckConstraint, DateTime, String, false, func, true
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base
from app.domain.permissions import Role
from app.models.common import CreatedAtMixin, one_of


class User(CreatedAtMixin, Base):
    __tablename__ = "users"
    __table_args__ = (
        CheckConstraint(one_of("role", Role), name="role_valid"),
        # Stops two accounts that differ only by capital letters.
        CheckConstraint("email = lower(email)", name="email_lowercase"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(String(254), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(100))
    password_hash: Mapped[str] = mapped_column(String(255))
    passkey_handle: Mapped[UUID] = mapped_column(unique=True, server_default=func.gen_random_uuid())
    reset_token_hash: Mapped[str | None] = mapped_column(String(64), unique=True, index=True)
    reset_expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    role: Mapped[str] = mapped_column(String(20))
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, server_default=true())
    price_alert_emails: Mapped[bool] = mapped_column(server_default=false())
    welcome_dismissed: Mapped[bool] = mapped_column(server_default=false())

    def __repr__(self) -> str:
        return f"<User {self.email}>"


class PendingRegistration(Base):
    __tablename__ = "pending_registrations"

    email: Mapped[str] = mapped_column(String(254), primary_key=True)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
