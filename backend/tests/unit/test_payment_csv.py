from datetime import date
from decimal import Decimal

import pytest

from app.domain.imports import ImportFileError, ImportRowsError
from app.modules.income.payment_csv import parse_payments

HEADER = "ticker,paid_on,kind,amount"
ROW = "BHP,2025-06-03,dividend,1.50"


def parse(text: str):
    return parse_payments(text.encode(), {"BHP": "AUD", "INTL": "USD"}, date(2025, 6, 4))


def test_normalises_receipts_without_rounding_or_converting_currencies():
    first, second = parse(
        "\ufeff Kind, Currency,amount,TICKER,paid_on\r\n\r\n"
        " DIVIDEND ,aud,900719925474099.91, bhp ,2025-06-03\r\n"
        "Distribution,,1,INTL,2025-06-04\r\n"
    )
    assert (first.row_number, second.row_number) == (3, 4)
    assert first.payment.amount == Decimal("900719925474099.91")
    assert first.payment.kind == "dividend" and first.payment.ticker == "BHP"
    assert second.payment.currency == "USD" and str(second.payment.amount) == "1.00"
    assert parse(f"{HEADER}\n{ROW}")[0].payment.currency == "AUD"


def test_gathers_errors_from_all_rows_including_currency_mismatches():
    with pytest.raises(ImportRowsError) as problem:
        parse(
            f"{HEADER},currency\n{ROW},USD\n\nunknown,2025-06-05,deposit,-1,AUD\n"
            "BHP,bad,dividend,1.001,AUD"
        )
    assert [(e.row, e.column) for e in problem.value.errors] == [
        (2, "currency"),
        (4, "ticker"),
        (4, "paid_on"),
        (4, "kind"),
        (4, "amount"),
        (5, "paid_on"),
        (5, "amount"),
    ]


@pytest.mark.parametrize("amount", ["", "0", "NaN", "$4", "1e2", '"1,000"', "10000000000000000"])
def test_rejects_non_cash_amounts(amount):
    with pytest.raises(ImportRowsError):
        parse(f"{HEADER}\nBHP,2025-06-01,dividend,{amount}")


@pytest.mark.parametrize(
    "text",
    [
        f"{HEADER},Amount\n{ROW},1.2",
        f"{HEADER},tax\n{ROW},0.20",
        f"{HEADER}\n{ROW},USD",
        f"{HEADER}\n{ROW}\x00",
        f'{HEADER}\n"unclosed',
        "ticker,amount\nBHP,36.90",
    ],
)
def test_rejects_ambiguous_or_malformed_files(text):
    with pytest.raises(ImportFileError):
        parse(text)


def test_respects_configured_row_limit(monkeypatch):
    monkeypatch.setattr("app.modules.income.payment_csv.IMPORT_MAX_ROWS", 1)
    with pytest.raises(ImportFileError, match="more than 1"):
        parse(f"{HEADER}\n{ROW}\n{ROW}")
