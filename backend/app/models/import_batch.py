from __future__ import annotations

from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import DateTime, ForeignKey, Index, Integer, String, text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base
from app.models.common import CreatedAtMixin

if TYPE_CHECKING:
    from app.models.user import User

FILE_NAME_LENGTH = 255


class ImportBatch(CreatedAtMixin, Base):
    __tablename__ = "import_batches"

    __table_args__ = (
        Index(
            "uq_active_import_file",
            "file_hash",
            unique=True,
            postgresql_where=text("rolled_back_at IS NULL"),
        ),
    )
    revision: Mapped[int] = mapped_column(server_default="1")
    rolled_back_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    id: Mapped[int] = mapped_column(primary_key=True)
    file_name: Mapped[str] = mapped_column(String(FILE_NAME_LENGTH))
    file_hash: Mapped[str] = mapped_column(String(64))
    row_count: Mapped[int] = mapped_column(Integer)
    imported_by_id: Mapped[int] = mapped_column(ForeignKey("users.id"))

    imported_by: Mapped[User] = relationship()

    def __repr__(self) -> str:
        return f"<ImportBatch {self.file_name}: {self.row_count} rows>"
