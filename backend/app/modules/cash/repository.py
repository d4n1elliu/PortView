from collections.abc import Iterable
from datetime import date

from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload

from app.models import CashTransfer, Security
from app.models.security import DEFAULT_CURRENCY


def currencies(db: Session) -> list[str]:
    return sorted(
        {
            DEFAULT_CURRENCY,
            *db.scalars(select(Security.currency).where(Security.archived_at.is_(None)).distinct()),
            *db.scalars(select(CashTransfer.currency).distinct()),
        }
    )


def transfers_through(db: Session, as_of: date) -> Iterable[CashTransfer]:
    return db.scalars(
        select(CashTransfer)
        .options(joinedload(CashTransfer.recorded_by))
        .where(CashTransfer.voided_at.is_(None), CashTransfer.effective_date <= as_of)
        .order_by(CashTransfer.id)
    )


def security_ids(db: Session, currency: str) -> set[int]:
    return set(
        db.scalars(
            select(Security.id).where(Security.currency == currency, Security.archived_at.is_(None))
        )
    )


def transfer_exists(db: Session, values: dict[str, object]) -> bool:
    match = select(CashTransfer.id).filter_by(**values, voided_at=None)
    return db.scalar(match) is not None


def lock_currency(db: Session, currency: str) -> None:
    # A currency can have transfers before its first security or trade exists.
    db.execute(select(func.pg_advisory_xact_lock(func.hashtext("portview.cash." + currency))))


def lock_transfer(db: Session, transfer_id: int) -> CashTransfer | None:
    return db.get(CashTransfer, transfer_id, with_for_update=True, populate_existing=True)
