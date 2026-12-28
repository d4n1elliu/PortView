from __future__ import annotations

from datetime import datetime
from enum import StrEnum
from typing import TYPE_CHECKING

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, Integer, String, text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base
from app.models.common import CreatedAtMixin, one_of
from app.portfolio_scope import PortfolioRecord

if TYPE_CHECKING:
    from app.models.user import User

FILE_NAME_LENGTH = 255


class ImportKind(StrEnum):
    TRADES = "trades"
    CASH = "cash"
    INCOME = "income"


class ImportBatch(PortfolioRecord, CreatedAtMixin, Base):
    __tablename__ = "import_batches"

    __table_args__ = (
        CheckConstraint(one_of("kind", ImportKind), name="kind_valid"),
        Index(
            "uq_active_import_file",
            "portfolio_owner_id",
            "file_hash",
            unique=True,
            postgresql_nulls_not_distinct=True,
            postgresql_where=text("rolled_back_at IS NULL"),
        ),
    )
    kind: Mapped[str] = mapped_column(String(12), server_default=ImportKind.TRADES)
    revision: Mapped[int] = mapped_column(server_default="1")
    rolled_back_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    id: Mapped[int] = mapped_column(primary_key=True)
    file_name: Mapped[str] = mapped_column(String(FILE_NAME_LENGTH))
    file_hash: Mapped[str] = mapped_column(String(64))
    row_count: Mapped[int] = mapped_column(Integer)
    imported_by_id: Mapped[int] = mapped_column(ForeignKey("users.id"))

    imported_by: Mapped[User] = relationship(foreign_keys=[imported_by_id])

    def __repr__(self) -> str:
        return f"<ImportBatch {self.file_name}: {self.row_count} rows>"
