"""Exercise the dashboard and read-only tools against the same in-memory ledger."""

import json
from datetime import date

import pytest

from app.ai.tools import portfolio_tools
from app.models import Role
from app.services import portfolio_performance, total_return
from app.services.ledger_errors import InvalidEntry
from app.services.portfolio_history import build_portfolio_history
from factories import buy, closes, make_security, make_user, sell

FIRST = date(2026, 1, 2)
SECOND = date(2026, 1, 5)
BASE = date(2026, 3, 3)
END = date(2026, 4, 3)


def tools_for(db):
    return {tool.name: tool for tool in portfolio_tools(db)}


@pytest.mark.parametrize("basis", ["price", "total"])
def test_partial_prices_are_disclosed_only_for_affected_dates_and_periods(
    client_with_session, fake_session, basis
):
    bhp, cba = make_security("BHP"), make_security("CBA")
    trades = [buy(bhp, "1", "10", on=FIRST), buy(cba, "1", "20", on=FIRST)]
    prices = closes(bhp, {FIRST: "10", BASE: "11", END: "12"})
    prices += closes(cba, {SECOND: "20", BASE: "20", END: "21"})
    db = fake_session(trades, prices)
    client = client_with_session(db, signed_in_as=make_user(Role.ANALYST))
    tools = tools_for(db)

    history = client.get("/portfolio/history").json()
    assert history[0]["unpriced"] == ["CBA"]
    assert history[0]["market_value"] == "10.00"
    assert history[1]["carried_forward"] == ["BHP"]
    assert not history[1].get("unpriced")
    assert history[1]["market_value"] == "30.00"
    assert json.loads(tools["get_portfolio_history"].invoke({})) == history

    perf = client.get("/portfolio/performance", params={"basis": basis}).json()
    periods = {p["period"]: p for p in perf["periods"]}
    assert periods["inception"]["unpriced"] == ["CBA"]
    assert periods["inception"]["carried_forward"] == ["BHP"]
    assert periods["1m"]["start_date"] == str(BASE)
    assert not periods["1m"].get("unpriced") and not periods["1m"].get("carried_forward")
    assert periods["1m"]["portfolio_return"] == "0.064516"
    tool = json.loads(tools["get_portfolio_performance"].invoke({"basis": basis}))
    assert tool["periods"] == perf["periods"]

    for period in ("inception", "1m"):
        params = {"basis": basis, "period": period}
        risk = client.get("/portfolio/risk", params=params).json()
        contributions = client.get("/portfolio/contributions", params=params).json()
        risk_tool = json.loads(tools["get_portfolio_risk"].invoke(params))
        for key in ("unpriced", "carried_forward"):
            expected = periods[period].get(key, [])
            assert risk.get(key, []) == risk_tool.get(key, []) == contributions[key] == expected


def test_unpriced_positions_are_not_a_zero_valuation_or_flat_return(client_with_data):
    bhp, cba = make_security("BHP"), make_security("CBA")
    # The only quotes are for a security bought after the latest priced date.
    trades = [buy(cba, "1", "20", on=FIRST), buy(bhp, "1", "10", on=END)]
    client = client_with_data(trades, closes(bhp, {FIRST: "10", SECOND: "11"}))
    history = client.get("/portfolio/history").json()
    assert all(row["market_value"] is None and row["unpriced"] == ["CBA"] for row in history)
    perf = client.get("/portfolio/performance").json()
    assert perf["periods"][-1]["portfolio_return"] is None
    assert perf["periods"][-1]["unpriced"] == ["CBA"]
    assert not perf["growth"]
    assert client.get("/portfolio/risk").json()["portfolio"] is None
    assert client.get("/portfolio/contributions").json()["portfolio_return"] is None


@pytest.mark.parametrize("closed", [False, True])
def test_currency_guard_includes_closed_trades_in_api_and_tools(
    client_with_session, fake_session, closed
):
    aud, usd = make_security("BHP"), make_security("ABC")
    usd.currency = "USD"
    trades = [buy(aud, "1", "10", on=FIRST), buy(usd, "1", "10", on=FIRST)]
    if closed:
        trades.append(sell(usd, "1", "20", on=SECOND))
    prices = closes(aud, {FIRST: "15", SECOND: "15"}) + closes(usd, {FIRST: "20", SECOND: "20"})
    with pytest.raises(InvalidEntry, match="single portfolio currency"):
        build_portfolio_history(iter(trades), prices)
    db = fake_session(trades, prices)
    client = client_with_session(db, signed_in_as=make_user(Role.ANALYST))
    tools = tools_for(db)
    for path, name in (
        ("history", "get_portfolio_history"),
        ("performance", "get_portfolio_performance"),
        ("risk", "get_portfolio_risk"),
        ("contributions", "get_return_contributions"),
    ):
        for params in [{}] if path == "history" else [{"basis": "price"}, {"basis": "total"}]:
            response = client.get(f"/portfolio/{path}", params=params)
            assert response.status_code == 422
            error = json.loads(tools[name].invoke(params))
            assert "single portfolio currency" in error["error"] == response.json()["detail"]


def test_price_benchmark_must_use_the_portfolio_currency(client_with_data, monkeypatch):
    stock = make_security("ABC")
    stock.currency = "USD"
    monkeypatch.setattr(portfolio_performance, "find_by_ticker", lambda *_: make_security("VAS"))
    client = client_with_data([buy(stock, "1", "10", on=FIRST)], closes(stock, {FIRST: "15"}))
    result = client.get("/portfolio/performance").json()
    assert result["benchmark"] is None
    assert result["periods"][-1]["portfolio_return"] == "0.500000"


def test_total_return_and_contributions_only_request_income_in_the_trading_currency(
    client_with_data, monkeypatch
):
    stock = make_security("ABC")
    stock.currency = "USD"
    requested = []

    def payments(db, today, currency):
        requested.append(currency)
        return [(stock.id, stock.ticker, SECOND, 1)]

    monkeypatch.setattr(total_return, "daily_income_by_security", payments)
    client = client_with_data(
        [buy(stock, "1", "10", on=FIRST)], closes(stock, {FIRST: "10", SECOND: "10"})
    )
    performance = client.get("/portfolio/performance?basis=total").json()
    contributions = client.get("/portfolio/contributions?basis=total").json()
    assert requested == ["USD", "USD"]
    assert performance["periods"][-1]["portfolio_return"] == "0.100000"
    assert contributions["portfolio_return"] == "0.100000"


def test_missing_opening_mark_counts_even_if_the_first_in_period_close_is_complete(
    client_with_data,
):
    bhp, cba = make_security("BHP"), make_security("CBA")
    trades = [buy(bhp, "1", "10", on=FIRST), buy(cba, "1", "20", on=BASE)]
    prices = closes(bhp, {FIRST: "10", BASE: "10", END: "11"}) + closes(cba, {END: "20"})
    response = client_with_data(trades, prices).get("/portfolio/performance").json()
    month = response["periods"][0]
    assert month["start_date"] == str(BASE)
    assert month["unpriced"] == ["CBA"]
    assert month["portfolio_return"] == "0.100000"
