import hashlib
from zoneinfo import ZoneInfo

from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload

from app.config import MARKET_TIMEZONE
from app.domain.imports import ImportDuplicateError
from app.models import ImportBatch
from app.models.import_batch import ImportKind
from app.services.ledger_errors import LedgerConflict, MissingEntry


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
