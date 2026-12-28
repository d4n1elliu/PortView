from datetime import date

from app.models import Role, TradeSide
from app.services.trades import (
    TradeQuery,
    TradeSort,
    list_all_trades,
    list_trades,
    list_trades_oldest_first,
)
from factories import buy, make_security, make_user, sell, sign_in

MONDAY = date(2026, 11, 9)
TUESDAY = date(2026, 11, 10)
WEDNESDAY = date(2026, 11, 11)


def quantities(trades) -> list[int]:
    return [int(trade.quantity) for trade in trades]


def test_trades_are_paged_newest_first(db, save):
    bhp = save(make_security("BHP"))
    save(buy(bhp, "1", "40", on=MONDAY), buy(bhp, "2", "40", on=TUESDAY))
    save(buy(bhp, "3", "40", on=TUESDAY))

    first_page, total = list_trades(db, TradeQuery(), limit=2, offset=0)
    second_page, _ = list_trades(db, TradeQuery(), limit=2, offset=2)

    assert total == 3
    assert quantities(first_page) == [3, 2]
    assert quantities(second_page) == [1]
    assert first_page[0].security.ticker == "BHP"


def test_activity_covers_every_page_and_rounds_each_trade_in_its_currency(
    db, save, client_with_session
):
    bhp, cba, apple = save(make_security("BHP"), make_security("CBA"), make_security("AAPL"))
    apple.currency = "USD"
    save(
        make_user(Role.ANALYST),
        buy(bhp, "1", "10.005", "1", on=MONDAY),
        buy(bhp, "0.5", "20.01", "0.50", on=TUESDAY),
        sell(bhp, "1", "11.125", "0.05", on=WEDNESDAY),
        buy(cba, "3", "20", "2", on=TUESDAY),
        buy(apple, "4", "25", "3", on=TUESDAY),
    )
    client = client_with_session(db)
    sign_in(client, Role.ANALYST)
    page = client.get("/trades?limit=1&sort=gross&order=asc&offset=1").json()
    assert page["total"] == 5
    assert [row["gross"] for row in page["items"]] == ["10.01"]
    assert page["items"][0]["trade_date"] == TUESDAY.isoformat()
    assert page["activity"] == [
        {
            "currency": "AUD",
            "securities": 2,
            "first_date": MONDAY.isoformat(),
            "last_date": WEDNESDAY.isoformat(),
            "buys": 3,
            "sells": 1,
            "purchases": "80.02",
            "sales": "11.13",
            "fees": "3.55",
        },
        {
            "currency": "USD",
            "securities": 1,
            "first_date": TUESDAY.isoformat(),
            "last_date": TUESDAY.isoformat(),
            "buys": 1,
            "sells": 0,
            "purchases": "100.00",
            "sales": "0.00",
            "fees": "3.00",
        },
    ]
    largest = client.get("/trades?sort=gross&order=desc&limit=1").json()
    assert largest["activity"] == page["activity"]
    assert largest["items"][0]["ticker"] == "AAPL"


def test_activity_applies_ticker_side_and_inclusive_dates_even_on_an_empty_page(
    db, save, client_with_session
):
    bhp, cba = save(make_security("BHP"), make_security("CBA"))
    save(
        make_user(Role.OPERATIONS),
        buy(bhp, "5", "12", on=MONDAY),
        buy(bhp, "2", "13", on=TUESDAY),
        sell(bhp, "1", "15", on=TUESDAY),
        buy(cba, "10", "11", on=TUESDAY),
        buy(bhp, "10", "12", on=WEDNESDAY),
    )
    client = client_with_session(db)
    sign_in(client, Role.OPERATIONS)
    params = {
        "ticker": "bhp",
        "side": "BUY",
        "date_from": TUESDAY,
        "date_to": TUESDAY,
        "offset": 25,
    }
    page = client.get("/trades", params=params).json()
    assert page["items"] == []
    assert page["total"] == 1
    assert page["activity"][0]["purchases"] == "26.00"
    assert client.get("/trades?ticker=UNKNOWN").json()["activity"] == []


def test_trades_oldest_first_keeps_the_saved_order_within_a_day(db, save):
    bhp = save(make_security("BHP"))
    save(buy(bhp, "1", "40", on=TUESDAY))
    save(buy(bhp, "2", "40", on=TUESDAY))
    save(buy(bhp, "3", "40", on=MONDAY))

    assert quantities(list_trades_oldest_first(db)) == [3, 1, 2]


def test_filters_narrow_the_trades_and_the_total(db, save):
    bhp, cba = save(make_security("BHP"), make_security("CBA"))
    save(
        buy(bhp, "1", "40", on=MONDAY),
        sell(bhp, "2", "41", on=TUESDAY),
        buy(cba, "3", "150", on=TUESDAY),
        buy(bhp, "4", "42", on=WEDNESDAY),
    )

    def matching(query: TradeQuery) -> list[int]:
        trades, total = list_trades(db, query, limit=10, offset=0)
        assert total == len(trades)
        return sorted(quantities(trades))

    assert matching(TradeQuery(ticker="BHP")) == [1, 2, 4]
    assert matching(TradeQuery(side=TradeSide.SELL)) == [2]
    assert matching(TradeQuery(date_from=TUESDAY)) == [2, 3, 4]
    assert matching(TradeQuery(date_to=TUESDAY)) == [1, 2, 3]
    assert matching(TradeQuery(ticker="BHP", date_from=TUESDAY, date_to=TUESDAY)) == [2]
    assert matching(TradeQuery(ticker="XYZ")) == []


def test_the_total_counts_every_match_not_just_the_page(db, save):
    bhp, cba = save(make_security("BHP"), make_security("CBA"))
    save(buy(bhp, "1", "40"), buy(bhp, "2", "40"), buy(cba, "3", "150"))

    page, total = list_trades(db, TradeQuery(ticker="BHP"), limit=1, offset=0)

    assert total == 2
    assert len(page) == 1


def test_trades_can_be_ordered_by_another_column(db, save):
    bhp, cba = save(make_security("BHP"), make_security("CBA"))
    save(buy(cba, "3", "150"), buy(bhp, "1", "40"), buy(cba, "2", "151"))

    by_quantity = TradeQuery(sort=TradeSort.QUANTITY, descending=False)
    by_ticker = TradeQuery(sort=TradeSort.TICKER, descending=False)

    assert quantities(list_all_trades(db, by_quantity)) == [1, 2, 3]
    assert quantities(list_all_trades(db, by_ticker)) == [1, 3, 2]
