from collections.abc import Iterable
from datetime import date
from decimal import Decimal

from sqlalchemy import Row, func, select
from sqlalchemy.orm import Session, joinedload

from app.models import CashTransfer, Security
from app.models.security import DEFAULT_CURRENCY
from app.modules.cash.schemas import CashExportFilters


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


def transfer_rows(
    db: Session, filters: CashExportFilters, end: date
) -> Iterable[Row[date, str, str, Decimal, str]]:
    query = (
        select(
            CashTransfer.effective_date,
            CashTransfer.kind,
            CashTransfer.currency,
            CashTransfer.amount,
            CashTransfer.reference,
        )
        .where(CashTransfer.voided_at.is_(None), CashTransfer.effective_date <= end)
        .order_by(CashTransfer.effective_date, CashTransfer.kind, CashTransfer.id)
    )
    if filters.date_from is not None:
        query = query.where(CashTransfer.effective_date >= filters.date_from)
    if filters.currency is not None:
        query = query.where(CashTransfer.currency == filters.currency)
    if filters.kind is not None:
        query = query.where(CashTransfer.kind == filters.kind)
    return db.execute(query.execution_options(yield_per=500))


def security_ids(db: Session, currencies: set[str]) -> set[int]:
    return set(
        db.scalars(
            select(Security.id).where(
                Security.currency.in_(currencies), Security.archived_at.is_(None)
            )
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


def transfer_batch_id(db: Session, transfer_id: int) -> int | None:
    return db.scalar(select(CashTransfer.import_batch_id).where(CashTransfer.id == transfer_id))


def batch_transfers(db: Session, batch_id: int) -> list[CashTransfer]:
    query = (
        select(CashTransfer)
        .where(CashTransfer.import_batch_id == batch_id)
        .order_by(CashTransfer.import_row)
        .execution_options(populate_existing=True)
    )
    return list(db.scalars(query))
