from datetime import datetime
from enum import StrEnum
from uuid import UUID, uuid4

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, String, false, text
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base
from app.models.common import one_of


class ActivityKind(StrEnum):
    SIGNED_IN = "signed_in"
    SIGN_IN_FAILED = "sign_in_failed"
    SIGNED_OUT = "signed_out"
    SESSIONS_REVOKED = "sessions_revoked"
    PASSWORD_CHANGED = "password_changed"
    PASSWORD_RESET = "password_reset"
    PASSKEY_ADDED = "passkey_added"
    PASSKEY_REMOVED = "passkey_removed"
    RECOVERY_CODES_REPLACED = "recovery_codes_replaced"
    TWO_FACTOR_DISABLED = "two_factor_disabled"


class AuthMethod(StrEnum):
    PASSWORD = "password"
    PASSKEY = "passkey"
    RECOVERY_CODE = "recovery_code"


class SecurityEvent(Base):
    __tablename__ = "security_events"
    __table_args__ = (
        CheckConstraint(one_of("kind", ActivityKind), name="kind_valid"),
        CheckConstraint(one_of("method", AuthMethod), name="method_valid"),
        CheckConstraint("sessions_ended >= 0", name="sessions_nonnegative"),
        Index("ix_security_events_history", "user_id", "created_at", "id"),
        Index(
            "ix_security_events_browser",
            "user_id",
            "browser_digest",
            "created_at",
            postgresql_where=text("browser_digest IS NOT NULL"),
        ),
    )

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    kind: Mapped[str] = mapped_column(String(32))
    method: Mapped[str | None] = mapped_column(String(16))
    client_label: Mapped[str] = mapped_column(String(48))
    sessions_ended: Mapped[int] = mapped_column(server_default="0")
    is_read: Mapped[bool] = mapped_column(server_default=false())
    new_browser: Mapped[bool] = mapped_column(server_default=false())
    browser_digest: Mapped[bytes | None]
