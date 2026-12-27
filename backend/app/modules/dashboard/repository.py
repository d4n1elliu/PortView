from uuid import UUID

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.models import DashboardLayout, DashboardPin, SavedView, User
from app.modules.dashboard.schemas import DashboardView


def snapshot(
    db: Session, user_id: int
) -> tuple[DashboardLayout | None, list[DashboardView], list[UUID]]:
    # Read the revision, shortcuts and their current labels in the same database snapshot.
    query = (
        select(
            DashboardLayout,
            SavedView.id,
            SavedView.name,
            SavedView.settings["page"].as_string(),
            DashboardPin.position,
        )
        .select_from(User)
        .outerjoin(DashboardLayout, DashboardLayout.user_id == User.id)
        .outerjoin(SavedView, SavedView.user_id == User.id)
        .outerjoin(DashboardPin, DashboardPin.view_id == SavedView.id)
        .where(User.id == user_id)
        .order_by(SavedView.name_key)
        .execution_options(populate_existing=True)
    )
    layout = None
    views = []
    pins = []
    for layout, view_id, name, page, position in db.execute(query):
        if view_id is not None:
            views.append(DashboardView(id=view_id, name=name, page=page))
            if position is not None:
                pins.append((position, view_id))
    return layout, views, [view_id for _, view_id in sorted(pins)]


def replace_pins(db: Session, user_id: int, pinned_ids: list[UUID]) -> None:
    owned = select(SavedView.id).where(SavedView.user_id == user_id)
    db.execute(delete(DashboardPin).where(DashboardPin.view_id.in_(owned)))
    db.add_all(
        DashboardPin(view_id=view_id, position=position)
        for position, view_id in enumerate(pinned_ids, start=1)
    )
