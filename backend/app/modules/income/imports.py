from sqlalchemy.orm import Session

from app.domain.imports import ImportDuplicateError, ImportRowsError, RowError
from app.models import ImportBatch, IncomePayment, User
from app.models.import_batch import ImportKind
from app.modules.cash.service import check_income_removal
from app.modules.income import repository
from app.modules.income.payment_csv import parse_payments
from app.modules.income.schemas import IncomePreview, PaymentDetails
from app.modules.income.service import add_to_totals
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
from app.services.securities import list_securities, lock_securities
from app.services.trades import first_purchase_dates


def _review(
    db: Session, content: bytes, *, lock: bool
) -> tuple[IncomePreview, dict[str, int], str]:
    securities = {s.ticker: s for s in list_securities(db)}
    currencies = {ticker: s.currency for ticker, s in securities.items()}
    rows = parse_payments(content, currencies, market_today())
    ids = {row.payment.ticker: securities[row.payment.ticker].id for row in rows}
    affected = set(ids.values())
    if lock:
        lock_securities(db, affected)
    file_hash = check_file(db, content)
    purchases = first_purchase_dates(db, affected)
    errors = []
    for row in rows:
        payment = row.payment
        first = purchases.get(ids[payment.ticker])
        if first is None or first > payment.paid_on:
            errors.append(
                RowError(
                    row.row_number,
                    "paid_on",
                    f"Record a purchase of {payment.ticker} on or before {payment.paid_on}.",
                )
            )
    if errors:
        raise ImportRowsError(errors)

    def key(payment: PaymentDetails) -> tuple:
        return ids[payment.ticker], payment.paid_on, payment.kind, payment.amount

    saved = repository.payment_keys(db, affected)
    mark_duplicates(((row, key(row.payment)) for row in rows), saved)
    totals = {}
    for row in rows:
        if row.selected:
            payment = row.payment
            add_to_totals(totals, payment.currency, payment.kind, payment.amount)
    review = review_token(
        file_hash,
        sorted((sid, currencies[ticker], purchases[sid]) for ticker, sid in ids.items()),
        sorted(saved.items()),
    )
    preview = IncomePreview(rows=rows, totals=[totals[c] for c in sorted(totals)], review=review)
    return preview, ids, file_hash


def preview_payments(db: Session, content: bytes) -> IncomePreview:
    return _review(db, content, lock=False)[0]


def import_payments(db: Session, file_name: str, content: bytes, review: str, user: User) -> int:
    preview, ids, file_hash = _review(db, content, lock=True)
    if review != preview.review:
        raise LedgerConflict("The file or payment history changed. Preview the payments again.")
    selected = [row for row in preview.rows if row.selected]
    if not selected:
        raise ImportDuplicateError("Every payment was skipped. Nothing was saved.")
    batch = record_batch(
        db,
        ImportKind.INCOME,
        file_name,
        file_hash,
        user,
        imported=len(selected),
        skipped=len(preview.rows) - len(selected),
    )
    db.add_all(
        IncomePayment(
            security_id=ids[row.payment.ticker],
            paid_on=row.payment.paid_on,
            kind=row.payment.kind,
            amount=row.payment.amount,
            recorded_by_id=user.id,
            import_batch_id=batch.id,
            import_row=row.row_number,
        )
        for row in selected
    )
    db.commit()
    return batch.row_count


def rollback_import(db: Session, batch_id: int, change: Change, user: User) -> ImportBatch:
    batch = lock_batch(db, batch_id, ImportKind.INCOME)
    if batch.revision != change.revision:
        raise LedgerConflict("This import has changed. Reload and review its payments again.")
    rows = repository.batch_payments(db, batch.id)
    if not rows or len(rows) != batch.row_count:
        raise LedgerConflict("The saved payments do not match the original import count.")
    active = [row for row in rows if row.voided_at is None]
    check_income_removal(db, active)
    void_imported_rows(db, batch, active, change.reason, user)
    db.commit()
    return batch
