from datetime import date

from factories import buy, closes, make_security, sell

MON = date(2026, 11, 9)
TUE = date(2026, 11, 10)
WED = date(2026, 11, 11)


def test_endpoint_returns_one_point_per_date_oldest_first(client_with_data):
    bhp = make_security("BHP")
    trades = [buy(bhp, "100", "40", fees="20", on=MON), sell(bhp, "40", "45", on=WED)]
    prices = closes(bhp, {MON: "41.005", TUE: "39", WED: "45"})

    response = client_with_data(trades, prices).get("/portfolio/history")

    assert response.status_code == 200
    assert response.json() == [
        {
            "date": "2026-11-09",
            "currency": "AUD",
            "market_value": "4100.50",
            "cost_basis": "4020.00",
            "unrealised_pnl": "80.50",
        },
        {
            "date": "2026-11-10",
            "currency": "AUD",
            "market_value": "3900.00",
            "cost_basis": "4020.00",
            "unrealised_pnl": "-120.00",
        },
        {
            "date": "2026-11-11",
            "currency": "AUD",
            "market_value": "2700.00",
            "cost_basis": "2412.00",
            "unrealised_pnl": "288.00",
        },
    ]


def test_endpoint_returns_an_empty_list_without_trades(client_with_data):
    bhp = make_security("BHP")

    response = client_with_data([], closes(bhp, {MON: "41"})).get("/portfolio/history")

    assert response.status_code == 200
    assert response.json() == []
