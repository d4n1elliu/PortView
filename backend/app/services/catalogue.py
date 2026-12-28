from datetime import UTC, datetime

from sqlalchemy import exists, or_, select
from sqlalchemy.orm import Session, load_only

from app.config import BENCHMARK_TICKER
from app.models import (
    AllocationPlan,
    IncomePayment,
    LedgerEvent,
    PriceAlert,
    ResearchDocument,
    Role,
    Security,
    StockSplit,
    Trade,
    User,
    WatchlistEntry,
)
from app.portfolio_scope import portfolio_for
from app.schemas.ledger import Change
from app.schemas.security import CatalogueEntry, EditSecurity, NewSecurity, SecurityRead
from app.services.inserts import insert_missing
from app.services.ledger_errors import InvalidEntry, LedgerConflict, MissingEntry
from app.services.market_time import market_today
from app.services.prices import latest_prices, price_snapshot
from app.services.splits import active_splits, by_ticker


def catalogue(db: Session) -> list[CatalogueEntry]:
    today = market_today()
    latest = latest_prices(db, today)
    splits = by_ticker(active_splits(db))
    entries = []
    for row in db.scalars(select(Security).order_by(Security.ticker)):
        quote = price_snapshot(latest.get(row.ticker), None, today, splits.get(row.ticker, []))
        entries.append(
            CatalogueEntry(
                **SecurityRead.model_validate(row).model_dump(),
                revision=row.revision,
                archived_at=row.archived_at,
                benchmark=row.ticker == BENCHMARK_TICKER,
                close=quote.close,
                price_date=quote.price_date,
                price_status=quote.status,
            )
        )
    return entries


def _snapshot(row: Security) -> dict:
    return {
        **SecurityRead.model_validate(row).model_dump(),
        "revision": row.revision,
        "status": "Archived" if row.archived_at else "Active",
    }


def _save(db: Session, row: Security, user: User, action: str, before=None, reason=None):
    if before is not None:
        row.revision += 1
    db.add(
        LedgerEvent(
            actor_id=user.id,
            entity_id=row.id,
            action=action,
            reason=reason,
            before=before,
            after=_snapshot(row),
        )
    )
    db.commit()
    return row


def add_security(db: Session, data: NewSecurity, user: User) -> Security:
    ids = insert_missing(db, Security, [data.model_dump()], ["ticker"], Security.id)
    if not ids:
        raise LedgerConflict(
            f"{data.ticker} already exists. Check the catalogue, including archived securities."
        )
    return _save(db, db.get(Security, ids[0]), user, "add_security")


def _lock(db: Session, ticker: str, revision: int) -> Security:
    row = db.scalar(
        select(Security)
        .where(Security.ticker == ticker.strip().upper())
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    if row is None:
        raise MissingEntry("Security not found.")
    if row.revision != revision:
        raise LedgerConflict("This security has changed. Refresh the catalogue and try again.")
    return row


def edit_security(db: Session, ticker: str, data: EditSecurity, user: User) -> Security:
    row = _lock(db, ticker, data.revision)
    if row.archived_at:
        raise LedgerConflict("Restore this security before editing it.")
    before = _snapshot(row)
    row.name, row.sector, row.asset_class = data.name, data.sector, data.asset_class
    if _snapshot(row) == before:
        raise InvalidEntry("Change at least one security detail.")
    return _save(db, row, user, "edit_security", before, data.reason)


def _in_targets(db: Session, row: Security) -> bool:
    targets = db.scalar(
        select(AllocationPlan.targets)
        .where(AllocationPlan.currency == row.currency)
        .order_by(AllocationPlan.revision.desc())
        .limit(1)
    )
    return bool(targets and row.ticker in targets)


def _check_unused(db: Session, row: Security) -> None:
    if row.ticker == BENCHMARK_TICKER:
        raise LedgerConflict("The configured benchmark cannot be archived.")
    if _in_targets(db, row):
        raise LedgerConflict("Remove this security from the current allocation targets first.")
    conflict = "This security has linked records. Only unused securities can be archived."
    ledger = (Trade, StockSplit, IncomePayment)
    shared = (ResearchDocument, WatchlistEntry, PriceAlert)
    if db.scalar(select(or_(*(exists().where(m.security_id == row.id) for m in shared)))):
        raise LedgerConflict(conflict)
    linked = select(or_(*(select(m.id).where(m.security_id == row.id).exists() for m in ledger)))
    if db.scalar(linked):
        raise LedgerConflict(conflict)
    owners = select(User).options(load_only(User.id, User.role)).where(User.role == Role.PERSONAL)
    for user in db.scalars(owners):
        with portfolio_for(db, user):
            if db.scalar(linked) or _in_targets(db, row):
                raise LedgerConflict(conflict)


def set_archived(
    db: Session, ticker: str, change: Change, user: User, *, archived: bool
) -> Security:
    row = _lock(db, ticker, change.revision)
    if bool(row.archived_at) == archived:
        raise LedgerConflict("The security already has this status. Refresh the catalogue.")
    if archived:
        _check_unused(db, row)
    before = _snapshot(row)
    row.archived_at = datetime.now(UTC) if archived else None
    action = "archive_security" if archived else "restore_security"
    return _save(db, row, user, action, before, change.reason)
