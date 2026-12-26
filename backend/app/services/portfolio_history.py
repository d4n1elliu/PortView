"""Reconstruct daily valuations from trades, splits and closing prices."""

from collections.abc import Iterable, Iterator
from dataclasses import dataclass
from datetime import date
from decimal import Decimal

from sqlalchemy.orm import Session

from app.models import Price, StockSplit, Trade
from app.services.positions import EMPTY_POSITION, ZERO, Position, apply_split, apply_trade
from app.services.prices import list_prices_of_traded_securities
from app.services.splits import active_splits, by_ticker, event_key, price_in_units, timeline
from app.services.trades import list_trades_oldest_first


@dataclass(frozen=True)
class HistoryPoint:
    """The open positions at the end of one date, added up. Values are not rounded."""

    as_of: date
    market_value: Decimal
    cost_basis: Decimal
    unrealised_pnl: Decimal
    # Purchases plus fees, less net sale proceeds.
    net_flow: Decimal


@dataclass(frozen=True)
class DailyValuation:
    point: HistoryPoint
    values: dict[str, Decimal]
    flows: dict[str, Decimal]
    unpriced: set[str]
    carried: set[str]


def list_portfolio_history(db: Session) -> list[HistoryPoint]:
    """Return one point per priced date, oldest first."""
    return build_portfolio_history(
        list_trades_oldest_first(db), list_prices_of_traded_securities(db), active_splits(db)
    )


def build_portfolio_history(
    trades: Iterable[Trade], prices: Iterable[Price], splits: Iterable[StockSplit] = ()
) -> list[HistoryPoint]:
    return [day.point for day in daily_valuations(trades, prices, splits)]


def daily_valuations(
    trades: Iterable[Trade], prices: Iterable[Price], splits: Iterable[StockSplit] = ()
) -> Iterator[DailyValuation]:
    """Value the portfolio on every date that has a price. Uses no database.

    The trades must be given oldest first. The prices can be in any order.
    The first point is the first priced date on which something is held.

    A trade counts from the first priced date on or after its trade date, so
    a weekend trade shows up on the next priced date. A security with no close
    on a date is valued at its most recent earlier close. A security with no
    close yet is left out of both the market value and the cost basis.
    """
    splits = list(splits)
    events = timeline(trades, splits)
    actions = by_ticker(splits)
    prices_by_date = _group_by_date(prices)

    positions: dict[str, Position] = {}
    latest_price: dict[str, Price] = {}
    unpriced: set[str] = set()
    index = 0
    started = False

    for day in sorted(prices_by_date):
        for price in prices_by_date[day]:
            latest_price[price.security.ticker] = price

        cash_traded: dict[str, Decimal] = {}
        while index < len(events) and event_key(events[index])[0] <= day:
            event = events[index]
            index += 1
            ticker = event.security.ticker
            position = positions.get(ticker, EMPTY_POSITION)
            if isinstance(event, StockSplit):
                positions[ticker] = apply_split(position, event)
            else:
                positions[ticker], flow = apply_trade(position, event)
                cash_traded[ticker] = cash_traded.get(ticker, ZERO) + flow

        open_positions = {
            ticker: position for ticker, position in positions.items() if position.is_open
        }
        if not started and not open_positions:
            continue
        started = True
        values = {
            ticker: position.quantity
            * price_in_units(latest_price[ticker], day, actions.get(ticker, ()))
            for ticker, position in open_positions.items()
            if ticker in latest_price
        }
        flows = {
            ticker: cash
            for ticker, cash in cash_traded.items()
            if ticker in latest_price and ticker not in unpriced
        }
        # A previously unpriced holding enters at market value, without a gain.
        for ticker in unpriced & values.keys():
            flows[ticker] = values[ticker]
        unpriced = open_positions.keys() - values.keys()
        carried = {ticker for ticker in values if latest_price[ticker].price_date < day}
        market_value = sum(values.values(), ZERO)
        cost_basis = sum((open_positions[ticker].cost_basis for ticker in values), ZERO)
        point = HistoryPoint(
            day, market_value, cost_basis, market_value - cost_basis, sum(flows.values(), ZERO)
        )
        yield DailyValuation(point, values, flows, unpriced, carried)


def _group_by_date(prices: Iterable[Price]) -> dict[date, list[Price]]:
    prices_by_date: dict[date, list[Price]] = {}
    for price in prices:
        prices_by_date.setdefault(price.price_date, []).append(price)
    return prices_by_date
