from sqlalchemy.orm import Session

from app.models import DashboardLayout, User, UserSession
from app.modules.dashboard import repository
from app.modules.dashboard.schemas import (
    PIN_LIMIT,
    DashboardChart,
    DashboardLayoutRead,
    DashboardLayoutUpdate,
)
from app.modules.saved_views.repository import lock_owner
from app.services.users import is_personal_account


class LayoutConflict(Exception):
    pass


def dismiss_welcome(db: Session, session: UserSession) -> None:
    owner = session.user if is_personal_account(session.user) else session
    if not owner.welcome_dismissed:
        owner.welcome_dismissed = True
        db.commit()


def read_layout(db: Session, session: UserSession) -> DashboardLayoutRead:
    user = session.user
    personal = is_personal_account(user)
    layout, views, pins = repository.snapshot(db, user.id) if personal else (None, [], [])
    return DashboardLayoutRead(
        can_manage=personal,
        welcome_dismissed=user.welcome_dismissed if personal else session.welcome_dismissed,
        revision=layout.revision if layout else 0,
        charts=layout.charts if layout and layout.charts is not None else list(DashboardChart),
        pin_limit=PIN_LIMIT,
        pinned_ids=pins,
        views=views,
    )


def update_layout(db: Session, user: User, change: DashboardLayoutUpdate) -> DashboardLayoutRead:
    # Use the same lock as saved view edits so a pin cannot race a deletion.
    lock_owner(db, user.id)
    layout, views, pins = repository.snapshot(db, user.id)
    if change.revision != (layout.revision if layout else 0):
        raise LayoutConflict("Your dashboard has changed elsewhere. Reload the latest layout.")
    if not set(change.pinned_ids).issubset(view.id for view in views):
        raise LayoutConflict("A saved view is unavailable. Reload the latest layout.")
    if layout is None:
        layout = DashboardLayout(user_id=user.id)
        db.add(layout)
    layout.revision = change.revision + 1
    layout.charts = None if change.charts == list(DashboardChart) else change.charts
    if change.pinned_ids != pins:
        repository.replace_pins(db, user.id, change.pinned_ids)
    db.commit()
    return DashboardLayoutRead(
        can_manage=True,
        welcome_dismissed=user.welcome_dismissed,
        revision=layout.revision,
        charts=change.charts,
        pin_limit=PIN_LIMIT,
        pinned_ids=change.pinned_ids,
        views=views,
    )
