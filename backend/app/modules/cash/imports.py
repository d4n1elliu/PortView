from collections import defaultdict
from collections.abc import Iterable
from datetime import date
from decimal import Decimal

from sqlalchemy.orm import Session

from app.domain.imports import ImportDuplicateError, ImportRowsError, RowError
from app.models import CashTransfer, ImportBatch, TransferKind, User
from app.models.import_batch import ImportKind
from app.modules.cash import repository
from app.modules.cash.schemas import (
    CashEntry,
    TransferImpact,
    TransferInput,
    TransferPreview,
)
from app.modules.cash.service import cash_history, first_shortfall, lock_ledger, signed_amount
from app.modules.cash.transfer_csv import parse_transfers
from app.schemas.ledger import Change
from app.services.import_batches import (
    check_file,
    lock_batch,
    mark_duplicates,
    record_batch,
    review_token,
    void_imported_rows,
)
from app.services.ledger_errors import LedgerConflict
from app.services.market_time import market_today

ZERO = Decimal("0.00")


def _key(row: TransferInput | CashEntry) -> tuple:
    amount = row.amount if isinstance(row, CashEntry) else signed_amount(row)
    return row.currency, row.effective_date, row.kind, amount, row.reference


def _project(
    entries: list[CashEntry],
    transfers: Iterable[tuple[int, TransferInput | CashTransfer]],
    *,
    reverse: bool = False,
) -> tuple[list[TransferImpact], list[RowError]]:
    history: dict[str, list[CashEntry]] = defaultdict(list)
    for entry in entries:
        history[entry.currency].append(entry)
    changes: dict[str, dict[date, Decimal]] = defaultdict(dict)
    debits: dict[str, dict[date, int]] = defaultdict(dict)
    deposits: dict[str, Decimal] = defaultdict(lambda: ZERO)
    withdrawals: dict[str, Decimal] = defaultdict(lambda: ZERO)
    for number, transfer in transfers:
        currency, day = transfer.currency, transfer.effective_date
        amount = -signed_amount(transfer) if reverse else signed_amount(transfer)
        daily = changes[currency]
        daily[day] = daily.get(day, ZERO) + amount
        if amount < 0:
            withdrawals[currency] -= amount
            debits[currency][day] = number
        else:
            deposits[currency] += amount

    balances, errors = [], []
    for currency in sorted(changes):
        saved = history[currency]
        before = saved[-1].balance if saved else ZERO
        balances.append(
            TransferImpact(
                currency=currency,
                before=before,
                deposits=deposits[currency],
                withdrawals=withdrawals[currency],
                after=before + deposits[currency] - withdrawals[currency],
            )
        )
        if rows := debits[currency]:
            issue = first_shortfall(currency, saved, changes[currency], min(rows))
            if issue:
                day, message = issue
                source = rows[max(d for d in rows if d <= day)]
                errors.append(RowError(source, "amount", message))
    return balances, errors


def _review(db: Session, content: bytes, *, lock: bool) -> tuple[TransferPreview, str]:
    today = market_today()
    rows = parse_transfers(content, set(repository.currencies(db)), today)
    currencies = {row.transfer.currency for row in rows}
    if lock:
        lock_ledger(db, currencies)
    file_hash = check_file(db, content)
    entries, _ = cash_history(db, today)
    relevant = [entry for entry in entries if entry.currency in currencies]
    saved = {_key(e): e.id for e in relevant if e.kind in TransferKind}
    mark_duplicates(((row, _key(row.transfer)) for row in rows), saved)
    balances, errors = _project(
        relevant, ((row.row_number, row.transfer) for row in rows if row.selected)
    )
    review = review_token(file_hash, [(e.id, _key(e)) for e in relevant])
    return TransferPreview(rows=rows, balances=balances, errors=errors, review=review), file_hash


def preview_transfers(db: Session, content: bytes) -> TransferPreview:
    return _review(db, content, lock=False)[0]


def import_transfers(db: Session, file_name: str, content: bytes, review: str, user: User) -> int:
    preview, file_hash = _review(db, content, lock=True)
    if review != preview.review:
        raise LedgerConflict("The file or cash history changed. Preview the transfers again.")
    if preview.errors:
        raise ImportRowsError(preview.errors)
    selected = [row for row in preview.rows if row.selected]
    if not selected:
        raise ImportDuplicateError("Every transfer was skipped. Nothing was saved.")
    batch = record_batch(
        db,
        ImportKind.CASH,
        file_name,
        file_hash,
        user,
        imported=len(selected),
        skipped=len(preview.rows) - len(selected),
    )
    db.add_all(
        CashTransfer(
            **row.transfer.model_dump(),
            recorded_by_id=user.id,
            import_batch_id=batch.id,
            import_row=row.row_number,
        )
        for row in selected
    )
    db.commit()
    return batch.row_count


def rollback_import(db: Session, batch_id: int, change: Change, user: User) -> ImportBatch:
    batch = lock_batch(db, batch_id, ImportKind.CASH)
    if batch.revision != change.revision:
        raise LedgerConflict("This import has changed. Reload and review its transfers again.")
    rows = repository.batch_transfers(db, batch.id)
    if not rows or len(rows) != batch.row_count:
        raise LedgerConflict("The saved transfers do not match the original import count.")
    active = [row for row in rows if row.voided_at is None]
    if active:
        lock_ledger(db, {row.currency for row in active})
        entries, _ = cash_history(db, market_today())
        _, errors = _project(entries, ((row.import_row, row) for row in active), reverse=True)
        if errors:
            raise LedgerConflict(errors[0].message)
    void_imported_rows(db, batch, active, change.reason, user)
    db.commit()
    return batch
