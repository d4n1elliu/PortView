from datetime import date

from app.config import IMPORT_MAX_ROWS
from app.domain.imports import ImportRowsError, RowError
from app.models import IncomeKind
from app.models.common import CASH_AMOUNT
from app.modules.income.schemas import PaymentDetails, PaymentPreviewRow
from app.schemas.common import CENTS, round_decimal
from app.services.csv_parsing import (
    RowErrors,
    decode_csv,
    parse_date,
    parse_decimal,
    parse_ticker,
    read_rows,
    validate_all,
)

REQUIRED_COLUMNS = ("ticker", "paid_on", "kind", "amount")


def parse_payments(
    content: bytes, currencies: dict[str, str], today: date
) -> list[PaymentPreviewRow]:
    rows = read_rows(
        decode_csv(content), REQUIRED_COLUMNS, IMPORT_MAX_ROWS, optional_columns=("currency",)
    )
    tickers = set(currencies)

    def validate(
        row: dict[str, str], number: int
    ) -> tuple[PaymentPreviewRow | None, list[RowError]]:
        errors = RowErrors(number)
        ticker = parse_ticker(row.get("ticker", ""), "ticker", tickers, errors)
        paid_on = parse_date(row.get("paid_on", ""), "paid_on", today, errors)
        kind = row.get("kind", "").lower()
        if kind not in IncomeKind:
            errors.add("kind", "Use dividend or distribution.")
        amount = parse_decimal(row.get("amount", ""), "amount", CASH_AMOUNT, errors)
        currency = row.get("currency", "").upper()
        if ticker and currency and currency != currencies[ticker]:
            errors.add("currency", f"Enter net income for {ticker} in {currencies[ticker]}.")
        if errors.errors:
            return None, errors.errors
        payment = PaymentDetails(
            ticker=ticker,
            paid_on=paid_on,
            kind=kind,
            amount=round_decimal(amount, CENTS),
            currency=currencies[ticker],
        )
        return PaymentPreviewRow(row_number=number, payment=payment), []

    payments, errors = validate_all(rows, validate)
    if errors:
        raise ImportRowsError(errors)
    return payments
