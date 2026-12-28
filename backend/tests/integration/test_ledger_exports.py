import csv
import io
from datetime import date
from decimal import Decimal

import pytest

from app.models import CashTransfer, IncomePayment, Role
from factories import buy, make_security, make_user, sign_in

CASH = "effective_date,kind,currency,amount,reference"
INCOME = "ticker,paid_on,kind,amount,currency"
DAY = date(2025, 3, 3)


@pytest.fixture
def operations(db, save, client_with_session):
    save(make_user(Role.OPERATIONS))
    client = client_with_session(db)
    sign_in(client, Role.OPERATIONS)
    return client


def download(client, ledger, **filters):
    response = client.get(f"/{ledger}/export", params=filters)
    assert response.status_code == 200, response.text
    name = "cash-transfers" if ledger == "cash" else "income-payments"
    assert response.headers["content-disposition"] == f'attachment; filename="portview-{name}.csv"'
    assert response.headers["content-type"] == "text/csv; charset=utf-8"
    assert response.headers["cache-control"] == "no-store"
    return response.content


def rows(content):
    return list(csv.reader(io.StringIO(content.decode("utf-8"), newline="")))


def preview(client, ledger, content):
    response = client.post(
        f"/{ledger}/import/preview", files={"file": ("export.csv", content, "text/csv")}
    )
    assert response.status_code == 200, response.text
    return response.json()


@pytest.mark.parametrize(
    ("ledger", "header", "entry", "other"),
    [
        (
            "cash",
            CASH,
            "2025-03-03,deposit,AUD,100.00,Opening",
            "2025-03-04,withdrawal,AUD,5.00,Draw",
        ),
        (
            "income",
            INCOME,
            "BHP,2025-03-03,dividend,10.00,AUD",
            "BHP,2025-03-04,distribution,5.00,AUD",
        ),
    ],
)
def test_download_tracks_imports_voids_and_rollbacks(
    operations, save, ledger, header, entry, other
):
    if ledger == "income":
        save(
            buy(make_security("BHP"), "1", "5", on=DAY),
            CashTransfer(
                recorded_by_id=1,
                currency="AUD",
                effective_date=DAY,
                kind="deposit",
                amount=5,
                reference="Funding",
            ),
        )
    content = f"{header}\n{other}\n{entry}".encode()
    review = preview(operations, ledger, content)["review"]
    result = operations.post(
        f"/{ledger}/import",
        files={"file": ("original.csv", content, "text/csv")},
        data={"review": review},
    )
    assert result.status_code == 201
    exported = download(operations, ledger)
    assert rows(exported) == [header.split(","), entry.split(","), other.split(",")]
    if ledger == "income":
        assert rows(download(operations, ledger, kind="distribution", ticker="bhp")) == [
            header.split(","),
            other.split(","),
        ]
        assert operations.get("/income/export?kind=transfer").status_code == 422
    else:
        assert rows(download(operations, ledger, kind="withdrawal", currency="AUD")) == [
            header.split(","),
            other.split(","),
        ]
        assert operations.get("/cash/export?kind=distribution").status_code == 422
        assert operations.get("/cash/export?kind=withdrawal&date_to=2025-03-03").status_code == 204
    matches = preview(operations, ledger, exported)["rows"]
    assert all(row["saved_id"] for row in matches)
    assert (
        operations.post(
            f"/{ledger}/{matches[1]['saved_id']}/void", json={"reason": "Wrong date"}
        ).status_code
        == 204
    )
    assert rows(download(operations, ledger)) == rows(exported)[:2]
    if ledger == "cash":
        assert operations.get("/cash/history").json()["cash_out"] == "0.00"
    batch = operations.get(f"/{ledger}/imports").json()["items"][0]
    assert operations.post(
        f"/{ledger}/imports/{batch['id']}/rollback",
        json={"revision": batch["revision"], "reason": "Wrong file"},
    ).is_success
    empty = operations.get(f"/{ledger}/export")
    assert empty.status_code == 204 and not empty.content
    assert "content-disposition" not in empty.headers
    assert empty.headers["cache-control"] == "no-store"
    if ledger == "cash":
        assert operations.get("/cash/history").json()["points"] == []


def test_manager_can_export_each_ledger_separately_across_currencies(db, save, client_with_session):
    owner, _ = save(make_user(Role.OPERATIONS), make_user(Role.PORTFOLIO_MANAGER, 2))
    local, foreign = make_security("BHP"), make_security("INTL")
    foreign.currency = "USD"
    for security in [local, foreign]:
        save(
            buy(security, "1", "10", on=DAY),
            CashTransfer(
                recorded_by=owner,
                currency=security.currency,
                effective_date=DAY,
                kind="deposit",
                amount=Decimal("9999999999999999.99"),
                reference="",
            ),
            IncomePayment(
                recorded_by=owner,
                security=security,
                paid_on=DAY,
                kind="dividend",
                amount=1,
            ),
        )
    client = client_with_session(db)
    sign_in(client, Role.PORTFOLIO_MANAGER)
    window = {"date_from": DAY.isoformat(), "date_to": DAY.isoformat()}
    assert rows(download(client, "cash", **window, currency="USD")) == [
        CASH.split(","),
        ["2025-03-03", "deposit", "USD", "9999999999999999.99", ""],
    ]
    assert rows(download(client, "income", **window, ticker=" bhp ")) == [
        INCOME.split(","),
        ["BHP", "2025-03-03", "dividend", "1.00", "AUD"],
    ]
    assert rows(download(client, "income", currency="USD"))[1:] == [
        ["INTL", "2025-03-03", "dividend", "1.00", "USD"],
    ]
    assert client.get("/income/export?currency=USD&ticker=BHP").status_code == 204
    for ledger in ("cash", "income"):
        assert len(rows(download(client, ledger))) == 3
        assert client.get(f"/{ledger}/export?date_to=2025-03-02").status_code == 204
        assert client.get(f"/{ledger}/export?date_from=2025-03-04").status_code == 204


def test_cash_references_are_quoted_and_match_the_original_on_preview(operations):
    references = [
        'Café, "開"\r\nsecond line',
        "'=literal",
        "=1+2",
        "+42",
        "-1",
        "@sum",
        "＝1+1",
        "=1" + "0" * 98,
    ]
    for reference in references:
        result = operations.post(
            "/cash",
            json={
                "effective_date": DAY.isoformat(),
                "kind": "deposit",
                "currency": "AUD",
                "amount": "1.10",
                "reference": reference,
            },
        )
        assert result.status_code == 201
    exported = download(operations, "cash")
    assert b'"\t=1+2"' in exported
    assert [row[-1] for row in rows(exported)[1:]] == [
        *references[:2],
        *("\t" + text for text in references[2:]),
    ]
    checked = preview(operations, "cash", exported)
    assert [row["transfer"]["reference"] for row in checked["rows"]] == references
    assert all(row["saved_id"] for row in checked["rows"])
    assert checked["balances"] == [] and checked["errors"] == []


def test_csv_includes_every_batch_in_order_with_a_single_header(operations, save):
    save(
        *(
            CashTransfer(
                recorded_by_id=1,
                currency="AUD",
                effective_date=DAY,
                kind="deposit",
                amount=1,
                reference=str(i),
            )
            for i in range(1001)
        )
    )
    exported = rows(download(operations, "cash"))
    assert exported[0] == CASH.split(",")
    assert [row[-1] for row in exported[1:]] == [str(i) for i in range(1001)]


@pytest.mark.parametrize("ledger", ["cash", "income"])
@pytest.mark.parametrize(
    "query",
    [
        "date_from=2025-01-02&date_to=2025-01-01",
        "date_to=2999-01-01",
        "date_from=bad",
        "currency=US",
        "offset=1",
    ],
)
def test_bad_filters_are_rejected_before_download(operations, ledger, query):
    response = operations.get(f"/{ledger}/export?{query}")
    assert response.status_code == 422
    assert "content-disposition" not in response.headers
