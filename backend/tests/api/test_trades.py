from decimal import Decimal

import pytest

from factories import buy, make_security


def test_the_export_is_downloaded_as_a_csv_file(client_with_data):
    trade = buy(make_security("BHP"), "10", "40")
    trade.fees = Decimal("1.50")

    response = client_with_data([trade]).get("/trades/export")

    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/csv")
    assert response.headers["content-disposition"] == 'attachment; filename="trades.csv"'
    assert response.text.splitlines()[1].endswith(",BHP,BUY,10,40,1.50")


@pytest.mark.parametrize(
    "params",
    [
        {"sort": "security_name"},
        {"order": "up"},
        {"side": "HOLD"},
        {"date_from": "yesterday"},
        {"date_from": "2026-11-13", "date_to": "2026-11-12"},
    ],
    ids=["unknown column", "unknown order", "unknown side", "not a date", "dates the wrong way"],
)
@pytest.mark.parametrize("path", ["/trades", "/trades/export"])
def test_a_filter_or_order_that_makes_no_sense_is_refused(client_with_data, path, params):
    assert client_with_data([]).get(path, params=params).status_code == 422


def test_a_start_date_equal_to_the_end_date_is_accepted(client_with_data):
    same_day = {"date_from": "2026-11-13", "date_to": "2026-11-13"}

    response = client_with_data([]).get("/trades", params=same_day)

    assert response.status_code == 200
    assert response.json()["activity"] == []
    assert response.json()["total"] == 0
