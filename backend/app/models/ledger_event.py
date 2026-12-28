from sqlalchemy import JSON, ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base
from app.models.common import CreatedAtMixin
from app.models.user import User
from app.portfolio_scope import PortfolioRecord


class LedgerEvent(PortfolioRecord, CreatedAtMixin, Base):
    __tablename__ = "ledger_events"

    id: Mapped[int] = mapped_column(primary_key=True)
    actor_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    actor: Mapped[User] = relationship(foreign_keys=[actor_id])
    action: Mapped[str] = mapped_column(String(32))
    entity_id: Mapped[int]
    reason: Mapped[str | None] = mapped_column(String(500))
    before: Mapped[dict | None] = mapped_column(JSON(none_as_null=True))
    after: Mapped[dict | None] = mapped_column(JSON(none_as_null=True))
