"""Calculate positions from trades and stock splits."""

from collections.abc import Iterable, Mapping
from dataclasses import dataclass, replace
from datetime import date, timedelta
from decimal import Decimal

from sqlalchemy.orm import Session

from app.domain.pricing import PriceStatus, price_status
from app.models import Price, Security, StockSplit, Trade
from app.modules.income.repository import income_by_security
from app.services.market_time import market_today
from app.services.positions import Position, calculate_position
from app.services.prices import latest_price_pairs
from app.services.splits import active_splits, by_ticker, price_in_units
from app.services.trades import list_trades_oldest_first
from app.services.valuation import Valuation, portfolio_weights, value_position


@dataclass(frozen=True)
class Holding:
    security: Security
    position: Position
    # None when the position is closed or the security has no stored price.
    valuation: Valuation | None = None
    # Share of priced holdings in the same currency, before filtering.
    weight: Decimal | None = None
    price_status: PriceStatus | None = None
    cash_income: Decimal = Decimal("0")
    day_change: Decimal | None = None
    previous_price_date: date | None = None


def list_holdings(db: Session, include_closed: bool, as_of: date | None = None) -> list[Holding]:
    """Return the position in every traded security, ordered by ticker.

    Give as_of to get the positions at the end of that date: only the trades
    made by then count, and each is valued at its latest price by then.
    """
    as_of = as_of or market_today()
    trades = list_trades_oldest_first(db, up_to=as_of)
    security_ids = {trade.security_id for trade in trades}
    latest, previous = latest_price_pairs(db, as_of, security_ids)
    holdings = build_holdings(
        trades,
        include_closed,
        latest,
        previous_prices=previous,
        as_of=as_of,
        splits=active_splits(db, security_ids),
    )
    income = income_by_security(db, as_of)
    return [replace(h, cash_income=income.get(h.security.id, Decimal("0"))) for h in holdings]


def find_holding(db: Session, security: Security) -> Holding:
    """Return the position in one security, with its share of the whole portfolio.

    A security that has never been traded has a position of zero.
    """
    for holding in list_holdings(db, include_closed=True):
        if holding.security.id == security.id:
            return holding
    return Holding(security, calculate_position([]))


def build_holdings(
    trades: Iterable[Trade],
    include_closed: bool,
    prices: Mapping[str, Price] | None = None,
    *,
    previous_prices: Mapping[str, Price] | None = None,
    as_of: date | None = None,
    splits: Iterable[StockSplit] = (),
) -> list[Holding]:
    """Group trades by security, then calculate and value each position. Uses no database.

    The trades must be given oldest first, and prices holds the latest price
    by ticker. An oversold position is always included, because it means the
    trades are wrong.
    """
    prices = prices or {}
    previous_prices = previous_prices or {}
    actions = by_ticker(splits)
    as_of = as_of or market_today()
    trades_by_ticker: dict[str, list[Trade]] = {}
    for trade in trades:
        trades_by_ticker.setdefault(trade.security.ticker, []).append(trade)

    holdings = []
    for ticker in sorted(trades_by_ticker):
        security_trades = trades_by_ticker[ticker]
        security = security_trades[0].security
        events = actions.get(ticker, [])
        position = calculate_position(
            security_trades, (s for s in events if s.effective_date <= as_of)
        )
        if not position.is_open:
            if include_closed or position.oversold_quantity > 0:
                holdings.append(Holding(security, position))
            continue

        price = prices.get(ticker)
        status = price_status(price.price_date if price else None, as_of)
        valuation = None
        if price is not None and status != "missing":
            valuation = value_position(
                position, price_in_units(price, as_of, events), price.price_date
            )
        holding = Holding(security, position, valuation, price_status=status)
        prior = previous_prices.get(ticker)
        if (
            valuation
            and status == "current"
            and prior
            and _consecutive(prior.price_date, valuation.price_date)
        ):
            previous_close = price_in_units(prior, as_of, events)
            if previous_close > 0:
                holding = replace(
                    holding,
                    day_change=valuation.last_price / previous_close - 1,
                    previous_price_date=prior.price_date,
                )
        holdings.append(holding)
    return _with_weights(holdings)


def _consecutive(previous: date, latest: date) -> bool:
    # Without an exchange calendar a holiday cannot be distinguished from a missing close.
    gap = 3 if latest.weekday() == 0 else 1
    return latest.weekday() < 5 and latest - previous == timedelta(days=gap)


def _with_weights(holdings: list[Holding]) -> list[Holding]:
    by_currency: dict[str, dict[str, Decimal]] = {}
    for holding in holdings:
        if holding.valuation is not None:
            values = by_currency.setdefault(holding.security.currency, {})
            values[holding.security.ticker] = holding.valuation.market_value
    weights = {}
    for values in by_currency.values():
        weights.update(portfolio_weights(values))
    return [replace(holding, weight=weights.get(holding.security.ticker)) for holding in holdings]
