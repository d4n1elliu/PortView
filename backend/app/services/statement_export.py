import csv
import hashlib
import io

from app.schemas.statement import Statement
from app.services.ledger_errors import LedgerConflict


def version_of(statement: Statement) -> str:
    return hashlib.sha256(statement.model_dump_json().encode()).hexdigest()


def _text(value: str) -> str:
    if value.lstrip().startswith(("=", "+", "-", "@")) or value.startswith(("\t", "\r", "\n")):
        return "'" + value
    return value


def positions_csv(statement: Statement, version: str) -> str:
    if version_of(statement) != version:
        raise LedgerConflict("The statement has changed. Refresh the statement before exporting.")
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(
        [
            "date_from",
            "date_to",
            "currency",
            "ticker",
            "name",
            "sector",
            "opening_units",
            "opening_price",
            "opening_price_date",
            "opening_price_status",
            "opening_value",
            "closing_units",
            "closing_price",
            "closing_price_date",
            "closing_price_status",
            "closing_value",
            "net_trade_cash",
            "income",
            "period_pnl",
            "oversold",
            "first_cash_shortfall",
        ]
    )
    for row in statement.positions:
        first, last = row.opening, row.closing
        writer.writerow(
            [
                statement.date_from,
                statement.date_to,
                statement.currency,
                _text(row.ticker),
                _text(row.name),
                _text(row.sector),
                first.quantity,
                first.price,
                first.price_date,
                first.price_status,
                first.value,
                last.quantity,
                last.price,
                last.price_date,
                last.price_status,
                last.value,
                row.trade_cash,
                row.income,
                row.pnl,
                row.oversold,
                statement.first_shortfall_on,
            ]
        )
    return output.getvalue()
