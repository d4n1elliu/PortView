from datetime import date

from app.config import IMPORT_MAX_ROWS
from app.domain.imports import ImportFileError, ImportRowsError, RowError
from app.models import TransferKind
from app.models.common import CASH_AMOUNT
from app.modules.cash.schemas import TransferDetails, TransferPreviewRow
from app.schemas.common import CENTS, round_decimal
from app.services.csv_parsing import (
    RowErrors,
    decode_csv,
    parse_date,
    parse_decimal,
    read_rows,
    validate_all,
)

REQUIRED_COLUMNS = ("effective_date", "kind", "currency", "amount")


def _validate(
    row: dict[str, str], number: int, currencies: set[str], today: date
) -> tuple[TransferPreviewRow | None, list[RowError]]:
    errors = RowErrors(number)
    day = parse_date(row.get("effective_date", ""), "effective_date", today, errors)
    kind = row.get("kind", "").lower()
    if kind not in TransferKind:
        errors.add("kind", "Use deposit or withdrawal.")
    currency = row.get("currency", "").upper()
    if currency not in currencies:
        errors.add("currency", "Choose a portfolio currency.")
    amount = parse_decimal(row.get("amount", ""), "amount", CASH_AMOUNT, errors)
    reference = row.get("reference", "")
    if len(reference) > 100:
        errors.add("reference", "Use up to 100 characters.")
    if errors.errors:
        return None, errors.errors
    transfer = TransferDetails(
        effective_date=day,
        kind=kind,
        currency=currency,
        amount=round_decimal(amount, CENTS),
        reference=reference,
    )
    return TransferPreviewRow(row_number=number, transfer=transfer), []


def parse_transfers(content: bytes, currencies: set[str], today: date) -> list[TransferPreviewRow]:
    text = decode_csv(content)
    if "\x00" in text:
        raise ImportFileError("Remove null characters from the CSV file.")
    rows = read_rows(text, REQUIRED_COLUMNS, IMPORT_MAX_ROWS, optional_columns=("reference",))
    transfers, errors = validate_all(
        rows, lambda row, number: _validate(row, number, currencies, today)
    )
    if errors:
        raise ImportRowsError(errors)
    return transfers
