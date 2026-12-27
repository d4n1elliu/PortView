import csv
import io
from collections.abc import Iterable, Iterator, Sequence
from datetime import date
from itertools import batched

from sqlalchemy.orm import Session

from app.modules.cash import repository as cash
from app.modules.cash.transfer_csv import REQUIRED_COLUMNS as TRANSFER_COLUMNS
from app.modules.income import repository as income
from app.modules.income.payment_csv import REQUIRED_COLUMNS as PAYMENT_COLUMNS
from app.modules.income.schemas import IncomeExportFilters
from app.schemas.ledger import LedgerExportFilters
from app.services.ledger_errors import InvalidEntry
from app.services.market_time import market_today

FORMULA_PREFIXES = tuple("=+-@＝＋－＠")


def _end_date(filters: LedgerExportFilters) -> date:
    today = market_today()
    end = filters.date_to or today
    if end > today:
        raise InvalidEntry("Choose an end date on or before today.")
    if filters.date_from and filters.date_from > end:
        raise InvalidEntry("The start date must not be after the end date.")
    return end


def _cell(value: object) -> object:
    # The quoted tab guards formula-like text in Excel and is trimmed by import preview.
    if isinstance(value, str) and value.lstrip().startswith(FORMULA_PREFIXES):
        return "\t" + value
    return value


def _csv(columns: tuple[str, ...], rows: Iterable[Sequence[object]]) -> Iterator[str]:
    output = io.StringIO(newline="")
    csv.writer(output).writerow(columns)
    writer = csv.writer(output, quoting=csv.QUOTE_NONNUMERIC)
    for batch in batched(rows, 500):
        for row in batch:
            writer.writerow(map(_cell, row))
        yield output.getvalue()
        output.seek(0)
        output.truncate()


def transfers_csv(db: Session, filters: LedgerExportFilters) -> Iterator[str]:
    rows = cash.transfer_rows(db, filters.date_from, _end_date(filters), filters.currency)
    return _csv((*TRANSFER_COLUMNS, "reference"), rows)


def payments_csv(db: Session, filters: IncomeExportFilters) -> Iterator[str]:
    rows = income.payment_rows(
        db, filters.date_from, _end_date(filters), filters.currency, filters.ticker
    )
    return _csv((*PAYMENT_COLUMNS, "currency"), rows)
