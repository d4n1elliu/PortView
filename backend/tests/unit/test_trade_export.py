from datetime import date

from app.services.trade_export import trades_to_csv
from factories import buy, make_security, sell

HEADER = "trade_date,ticker,side,quantity,price,fees"


def test_an_export_has_one_row_per_trade_in_the_order_given():
    bhp = make_security("BHP")
    trades = [
        sell(bhp, "250", "45.72", fees="29.95", on=date(2026, 5, 5)),
        buy(bhp, "0.5", "41.85", on=date(2025, 11, 18)),
    ]

    assert trades_to_csv(trades).splitlines() == [
        HEADER,
        "2026-05-05,BHP,SELL,250,45.72,29.95",
        "2025-11-18,BHP,BUY,0.5,41.85,0",
    ]


def test_an_export_of_no_trades_is_just_the_header():
    assert trades_to_csv([]) == HEADER + "\n"
