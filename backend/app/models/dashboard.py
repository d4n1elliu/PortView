from uuid import UUID

from sqlalchemy import ARRAY, CheckConstraint, ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


class DashboardLayout(Base):
    __tablename__ = "dashboard_layouts"
    __table_args__ = (CheckConstraint("revision > 0", name="positive_revision"),)

    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    # Null follows the default layout. An empty list hides all charts.
    charts: Mapped[list[str] | None] = mapped_column(ARRAY(String(32)))
    revision: Mapped[int] = mapped_column(server_default="1")


class DashboardPin(Base):
    __tablename__ = "dashboard_pins"
    __table_args__ = (CheckConstraint("position BETWEEN 1 AND 4", name="position_valid"),)

    view_id: Mapped[UUID] = mapped_column(
        ForeignKey("saved_views.id", ondelete="CASCADE"), primary_key=True
    )
    position: Mapped[int]
