from datetime import date

from factories import buy, closes, make_security, sell


def test_endpoint_returns_open_positions(client_with_data):
    bhp, cba = make_security("BHP"), make_security("CBA", sector="Financials")
    trades = [buy(bhp, "100", "40", fees="20"), buy(cba, "10", "150"), sell(cba, "10", "160")]

    response = client_with_data(trades).get("/holdings")

    assert response.status_code == 200
    assert response.json() == [
        {
            "ticker": "BHP",
            "security_name": "BHP Limited",
            "sector": "Materials",
            "asset_class": "Equity",
            "currency": "AUD",
            "quantity": "100",
            "average_cost": "40.200000",
            "cost_basis": "4020.00",
            "realised_pnl": "0.00",
            "oversold_quantity": "0",
            "last_price": None,
            "price_date": None,
            "previous_price_date": None,
            "day_change": None,
            "cash_income": "0.00",
            "price_status": "missing",
            "market_value": None,
            "unrealised_pnl": None,
            "unrealised_return": None,
            "weight": None,
        }
    ]


def test_endpoint_returns_the_valuation_when_a_price_is_stored(client_with_data):
    bhp = make_security("BHP")
    trades = [buy(bhp, "100", "40", fees="20")]

    response = client_with_data(trades, closes(bhp, {date(2026, 11, 13): "46"})).get("/holdings")

    holding = response.json()[0]
    assert holding["last_price"] == "46"
    assert holding["price_date"] == "2026-11-13"
    assert holding["market_value"] == "4600.00"
    assert holding["unrealised_pnl"] == "580.00"
    assert holding["unrealised_return"] == "0.144279"
    assert holding["weight"] == "1.000000"


def test_endpoint_includes_closed_positions_when_asked(client_with_data):
    bhp, cba = make_security("BHP"), make_security("CBA", sector="Financials")
    trades = [buy(bhp, "100", "40"), buy(cba, "10", "150"), sell(cba, "10", "160")]

    response = client_with_data(trades).get("/holdings", params={"include_closed": "true"})

    assert [holding["ticker"] for holding in response.json()] == ["BHP", "CBA"]
    assert response.json()[1]["average_cost"] is None


def test_endpoint_accepts_a_past_date_and_refuses_a_future_one(client_with_data):
    client = client_with_data([])

    assert client.get("/holdings", params={"as_of": "2026-06-30"}).status_code == 200

    response = client.get("/holdings", params={"as_of": "2999-01-01"})
    assert response.status_code == 422
    assert response.json() == {"detail": "The date must not be in the future."}
