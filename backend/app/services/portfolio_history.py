"""Reconstruct daily valuations from trades, splits and closing prices."""

from collections.abc import Iterable, Iterator
from dataclasses import dataclass
from datetime import date
from decimal import Decimal

from sqlalchemy.orm import Session

from app.models import Price, StockSplit, Trade
from app.schemas.common import CENTS, round_decimal
from app.services.ledger_errors import InvalidEntry
from app.services.market_time import market_today
from app.services.positions import EMPTY_POSITION, ZERO, Position, apply_split, apply_trade
from app.services.prices import list_prices_of_traded_securities
from app.services.splits import active_splits, by_ticker, event_key, price_in_units, timeline
from app.services.trades import list_trades_oldest_first


@dataclass(frozen=True)
class HistoryPoint:
    """Use exact values for returns and per-position cents for monetary reports."""

    as_of: date
    market_value: Decimal
    cost_basis: Decimal
    unrealised_pnl: Decimal
    # Purchases plus fees, less net sale proceeds.
    net_flow: Decimal
    currency: str | None
    unpriced: tuple[str, ...]
    carried_forward: tuple[str, ...]
    reported_market_value: Decimal
    reported_cost_basis: Decimal

    @property
    def entirely_unpriced(self) -> bool:
        return bool(self.unpriced) and self.market_value == ZERO


@dataclass(frozen=True)
class DailyValuation:
    point: HistoryPoint
    values: dict[str, Decimal]
    flows: dict[str, Decimal]
    oldest_close: date | None
    oversold: bool


def list_portfolio_history(db: Session) -> list[HistoryPoint]:
    """Return one point per priced date, oldest first."""
    today = market_today()
    return build_portfolio_history(
        list_trades_oldest_first(db, up_to=today),
        list_prices_of_traded_securities(db, up_to=today),
        active_splits(db),
    )


def build_portfolio_history(
    trades: Iterable[Trade], prices: Iterable[Price], splits: Iterable[StockSplit] = ()
) -> list[HistoryPoint]:
    return [day.point for day in daily_valuations(trades, prices, splits)]


def daily_valuations(
    trades: Iterable[Trade],
    prices: Iterable[Price],
    splits: Iterable[StockSplit] = (),
    *,
    extra_dates: Iterable[date] = (),
) -> Iterator[DailyValuation]:
    """Value positions on priced dates and any requested ledger dates.

    The trades must be given oldest first. The prices can be in any order.
    Explicit dates also include cash-only days before the first holding.

    A trade counts from the first valuation on or after its trade date.
    Use the latest available close. Until a security has a price, exclude it
    from both the market value and the cost basis.
    """
    splits = list(splits)
    events = timeline(trades, splits)
    # Closed trades still affect historical flows and returns.
    currencies = {event.security.currency for event in events if isinstance(event, Trade)}
    if len(currencies) > 1:
        raise InvalidEntry("Portfolio analytics require a single portfolio currency.")
    currency = next(iter(currencies), None)
    actions = by_ticker(splits)
    prices_by_date = _group_by_date(prices)
    requested = set(extra_dates)

    positions: dict[str, Position] = {}
    latest_price: dict[str, Price] = {}
    unpriced: set[str] = set()
    index = 0
    started = False
    oversold = False

    for day in sorted(prices_by_date.keys() | requested):
        for price in prices_by_date.get(day, ()):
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
                if positions[ticker].oversold_quantity:
                    oversold = True
                cash_traded[ticker] = cash_traded.get(ticker, ZERO) + flow

        open_positions = {
            ticker: position for ticker, position in positions.items() if position.is_open
        }
        if not started and not open_positions and day not in requested:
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
            as_of=day,
            market_value=market_value,
            cost_basis=cost_basis,
            unrealised_pnl=market_value - cost_basis,
            net_flow=sum(flows.values(), ZERO),
            currency=currency,
            unpriced=tuple(sorted(unpriced)),
            carried_forward=tuple(sorted(carried)),
            reported_market_value=sum(
                (round_decimal(value, CENTS) for value in values.values()), Decimal("0.00")
            ),
            reported_cost_basis=sum(
                (open_positions[ticker].reported_cost_basis for ticker in values), Decimal("0.00")
            ),
        )
        oldest = min(
            (latest_price[ticker].price_date for ticker in carried), default=day if values else None
        )
        yield DailyValuation(point, values, flows, oldest, oversold)


def _group_by_date(prices: Iterable[Price]) -> dict[date, list[Price]]:
    prices_by_date: dict[date, list[Price]] = {}
    for price in prices:
        prices_by_date.setdefault(price.price_date, []).append(price)
    return prices_by_date
