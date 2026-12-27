from datetime import date
from decimal import Decimal

import pytest

from app.domain.imports import ImportFileError, ImportRowsError
from app.modules.cash.transfer_csv import parse_transfers

HEADER = "effective_date,kind,currency,amount"
ROW = "2026-01-05,deposit,AUD,10"


def parse(text):
    return parse_transfers(text.encode(), {"AUD"}, date(2026, 1, 6))


def test_csv_honours_original_lines_and_keeps_exact_cents():
    rows = parse(
        "\ufeffCurrency, Effective_Date, KIND, amount,reference\r\n"
        '\r\n aud ,2026-01-06, DEPOSIT , 900719925474099.91,"Opening, cash"\r\n'
        "AUD,2026-01-06,Withdrawal,1,\r\n"
    )
    assert [row.row_number for row in rows] == [3, 4]
    first, second = (row.transfer for row in rows)
    assert first.kind == "deposit" and first.currency == "AUD"
    assert first.reference == "Opening, cash"
    assert first.amount == Decimal("900719925474099.91")
    assert second.kind == "withdrawal" and second.reference == ""
    assert str(second.amount) == "1.00"
    assert parse(f"{HEADER}\n{ROW}")[0].transfer.reference == ""


def test_reports_all_invalid_fields_with_original_row_numbers():
    with pytest.raises(ImportRowsError) as problem:
        parse(
            f"{HEADER},reference\n{ROW},ok\n\n2026-01-07,dividend,USD,-3,{'x' * 101}\n"
            "bad,withdrawal,AUD,1.234,foo"
        )
    assert [(e.row, e.column) for e in problem.value.errors] == [
        (4, "effective_date"),
        (4, "kind"),
        (4, "currency"),
        (4, "amount"),
        (4, "reference"),
        (5, "effective_date"),
        (5, "amount"),
    ]


@pytest.mark.parametrize("amount", ["", "0", "1e2", "$10", "10000000000000000", '"1,000"'])
def test_rejects_ambiguous_or_out_of_range_amounts(amount):
    with pytest.raises(ImportRowsError) as problem:
        parse(f"{HEADER}\n2026-01-05,deposit,AUD,{amount}")
    assert [e.column for e in problem.value.errors] == ["amount"]


@pytest.mark.parametrize(
    "text",
    [
        "",
        HEADER,
        f"{HEADER},Amount\n{ROW},20",
        "kind,amount\ndeposit,20",
        f"{HEADER},balance\n{ROW},30",
        f"{HEADER}\n{ROW},000",
        f'{HEADER},reference\n{ROW},"unfinished',
        f"{HEADER},reference\n{ROW},null\x00byte",
        f"{HEADER},reference\n{ROW},{'x' * 140000}",
    ],
)
def test_rejects_malformed_or_ambiguous_files(text):
    with pytest.raises(ImportFileError):
        parse(text)


def test_respects_configured_row_limit(monkeypatch):
    monkeypatch.setattr("app.modules.cash.transfer_csv.IMPORT_MAX_ROWS", 1)
    with pytest.raises(ImportFileError, match="more than 1"):
        parse(f"{HEADER}\n{ROW}\n{ROW}")
