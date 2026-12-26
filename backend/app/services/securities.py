from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Security
from app.services.ledger_errors import LedgerConflict


def list_securities(db: Session) -> list[Security]:
    return list(
        db.scalars(select(Security).where(Security.archived_at.is_(None)).order_by(Security.ticker))
    )


def find_by_ticker(db: Session, ticker: str, *, lock: bool = False) -> Security | None:
    query = select(Security).where(
        Security.ticker == ticker.strip().upper(), Security.archived_at.is_(None)
    )
    return db.scalar(query.with_for_update() if lock else query)


def security_ids_by_ticker(db: Session) -> dict[str, int]:
    query = select(Security.ticker, Security.id).where(Security.archived_at.is_(None))
    return dict(db.execute(query).all())


def lock_securities(db: Session, ids: set[int]) -> None:
    # Recheck after taking the lock in case a ticker was archived since the lookup.
    locked = db.scalars(
        select(Security.id)
        .where(Security.id.in_(ids), Security.archived_at.is_(None))
        .order_by(Security.id)
        .with_for_update()
    )
    if set(locked) != ids:
        raise LedgerConflict("A security is no longer available. Reload the catalogue.")
