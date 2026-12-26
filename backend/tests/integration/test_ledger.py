import pytest

from app.models import Role
from factories import make_security, make_user, sign_in

BUY = "2026-02-02,BHP,BUY,10,20,2.50"
SELL = "2026-02-03,BHP,SELL,8,21,1"


@pytest.fixture
def operations(db, save, client_with_session):
    save(make_security("BHP"), make_security("CBA"), make_user(Role.OPERATIONS))
    client = client_with_session(db)
    sign_in(client, Role.OPERATIONS)
    return client


def upload(client, *rows, preview=False, **fields):
    content = "\n".join(("trade_date,ticker,side,quantity,price,fees", *rows))
    url = "/trades/import/preview" if preview else "/trades/import"
    return client.post(url, files={"file": ("test.csv", content, "text/csv")}, data=fields)


def test_preview_is_read_only_and_matches_normalised_trades(operations):
    client = operations
    assert upload(client, BUY).status_code == 201
    rows = ("2026-02-02,bhp,buy,10.0,20.00,2.5", SELL, SELL)
    preview = upload(client, *rows, preview=True).json()
    assert preview["buys"] == 0 and preview["sells"] == 1
    assert preview["fees"] == {"AUD": "1"}
    assert preview["rows"][0]["saved_matches"] == 1
    assert preview["rows"][2]["repeats_row"] == 3
    assert preview["errors"] == []
    assert client.get("/trades/imports").json()["total"] == 1
    assert upload(client, *rows).status_code == 409
    assert upload(client, *rows, review=preview["review"], keep="2").status_code == 409
    assert upload(client, *rows, review=preview["review"]).json() == {"imported": 1}
    assert client.get("/trades").json()["total"] == 2
    assert upload(client, *rows, preview=True).status_code == 409


def test_identical_fills_can_be_confirmed_and_stale_reviews_are_refused(operations):
    client = operations
    rows = (BUY, BUY)
    first = upload(client, *rows, preview=True, keep="3").json()
    assert first["buys"] == 2
    assert upload(client, BUY.replace("10,", "3,")).status_code == 201
    assert upload(client, *rows, keep="3", review=first["review"]).status_code == 409
    current = upload(client, *rows, preview=True, keep="3").json()
    assert upload(client, *rows, keep="3", review=current["review"]).json() == {"imported": 2}


def test_invalid_selection_and_empty_import_save_nothing(operations):
    client = operations
    assert upload(client, "bad", preview=True).status_code == 422
    preview = upload(client, SELL, preview=True).json()
    assert preview["errors"][0]["row"] == 2
    assert upload(client, SELL, review=preview["review"]).status_code == 422
    assert upload(client, BUY).status_code == 201
    review = upload(client, BUY, BUY, preview=True).json()["review"]
    assert upload(client, BUY, BUY, review=review).status_code == 409
    assert client.get("/trades/imports").json()["total"] == 1
