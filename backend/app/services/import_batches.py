import hashlib
import json
from collections.abc import Iterable
from datetime import UTC, datetime
from zoneinfo import ZoneInfo

from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload

from app.config import MARKET_TIMEZONE
from app.domain.imports import ImportDuplicateError
from app.models import CashTransfer, ImportBatch, IncomePayment, LedgerEvent, User
from app.models.import_batch import FILE_NAME_LENGTH, ImportKind
from app.schemas.import_batch import ImportPreviewRow
from app.services.ledger_errors import LedgerConflict, MissingEntry


def mark_duplicates(
    rows: Iterable[tuple[ImportPreviewRow, tuple]], saved: dict[tuple, int]
) -> None:
    seen = {}
    for row, key in rows:
        row.saved_id = saved.get(key)
        row.repeats_row = seen.get(key)
        seen.setdefault(key, row.row_number)


def review_token(file_hash: str, *history: object) -> str:
    snapshot = json.dumps([file_hash, *history], default=str)
    return hashlib.sha256(snapshot.encode()).hexdigest()


def check_file(db: Session, content: bytes) -> str:
    file_hash = hashlib.sha256(content).hexdigest()
    statement = (
        select(ImportBatch)
        .options(joinedload(ImportBatch.imported_by))
        .where(ImportBatch.file_hash == file_hash, ImportBatch.rolled_back_at.is_(None))
    )
    earlier = db.scalar(statement)
    if earlier is not None:
        imported_on = earlier.created_at.astimezone(ZoneInfo(MARKET_TIMEZONE)).date()
        raise ImportDuplicateError(
            f"This file was already imported as '{earlier.file_name}' on "
            f"{imported_on.day} {imported_on:%b %Y} "
            f"by {earlier.imported_by.name}. Nothing was saved."
        )
    return file_hash


def record_batch(
    db: Session,
    kind: ImportKind,
    file_name: str,
    file_hash: str,
    user: User,
    *,
    imported: int,
    skipped: int,
) -> ImportBatch:
    batch = ImportBatch(
        kind=kind,
        file_name=file_name[:FILE_NAME_LENGTH],
        file_hash=file_hash,
        row_count=imported,
        imported_by_id=user.id,
    )
    db.add(batch)
    db.flush()
    action, unit = {
        ImportKind.TRADES: ("import", "trades"),
        ImportKind.CASH: ("import_cash", "transfers"),
        ImportKind.INCOME: ("import_income", "payments"),
    }[kind]
    db.add(
        LedgerEvent(
            actor_id=user.id,
            action=action,
            entity_id=batch.id,
            after={"file": batch.file_name, unit: imported, "skipped": skipped},
        )
    )
    return batch


def void_imported_rows(
    db: Session,
    batch: ImportBatch,
    active: list[CashTransfer] | list[IncomePayment],
    reason: str,
    user: User,
) -> None:
    unit = {ImportKind.CASH: "transfers", ImportKind.INCOME: "payments"}[batch.kind]
    batch.rolled_back_at = datetime.now(UTC)
    batch.revision += 1
    for row in active:
        row.voided_at = batch.rolled_back_at
    db.add(
        LedgerEvent(
            actor_id=user.id,
            action=f"rollback_{batch.kind}",
            entity_id=batch.id,
            reason=reason,
            before={"file": batch.file_name, unit: len(active)},
        )
    )


def lock_batch(db: Session, batch_id: int, kind: ImportKind) -> ImportBatch:
    batch = db.get(ImportBatch, batch_id, with_for_update=True, populate_existing=True)
    if batch is None or batch.kind != kind:
        raise MissingEntry("Import not found.")
    if batch.rolled_back_at:
        raise LedgerConflict("This import has already been rolled back.")
    return batch


def list_import_batches(
    db: Session, kind: ImportKind, limit: int, offset: int
) -> tuple[list[ImportBatch], int]:
    total = db.scalar(select(func.count(ImportBatch.id)).where(ImportBatch.kind == kind)) or 0
    statement = (
        select(ImportBatch)
        .where(ImportBatch.kind == kind)
        .options(joinedload(ImportBatch.imported_by))
        .order_by(ImportBatch.created_at.desc(), ImportBatch.id.desc())
        .limit(limit)
        .offset(offset)
    )
    return list(db.scalars(statement)), total
