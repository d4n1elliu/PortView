"""Current positions, calculated from the trades. Nothing is stored."""

from collections.abc import Iterable, Mapping
from dataclasses import dataclass, replace
from datetime import date
from decimal import Decimal

from sqlalchemy.orm import Session

from app.models import Price, Security, StockSplit, Trade
from app.services.income import income_by_security
from app.services.market_time import market_today
from app.services.positions import Position, calculate_position
from app.services.price_quality import PriceStatus, price_status
from app.services.prices import latest_prices
from app.services.splits import active_splits, by_ticker, price_in_units
from app.services.trades import list_trades_oldest_first
from app.services.valuation import Valuation, portfolio_weights, value_position


@dataclass(frozen=True)
class Holding:
    security: Security
    position: Position
    # None when the position is closed or the security has no stored price.
    valuation: Valuation | None = None
    # Share of the market value of priced positions.
    weight: Decimal | None = None
    price_status: PriceStatus | None = None
    cash_income: Decimal = Decimal("0")


def list_holdings(db: Session, include_closed: bool, as_of: date | None = None) -> list[Holding]:
    """Return the position in every traded security, ordered by ticker.

    Give as_of to get the positions at the end of that date: only the trades
    made by then count, and each is valued at its latest price by then.
    """
    as_of = as_of or market_today()
    trades = list_trades_oldest_first(db, up_to=as_of)
    holdings = build_holdings(
        trades,
        include_closed,
        latest_prices(db, up_to=as_of),
        as_of=as_of,
        splits=active_splits(db),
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
    as_of: date | None = None,
    splits: Iterable[StockSplit] = (),
) -> list[Holding]:
    """Group trades by security, then calculate and value each position. Uses no database.

    The trades must be given oldest first, and prices holds the latest price
    by ticker. An oversold position is always included, because it means the
    trades are wrong.
    """
    prices = prices or {}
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
        holdings.append(Holding(security, position, valuation, price_status=status))
    return _with_weights(holdings)


def _with_weights(holdings: list[Holding]) -> list[Holding]:
    """Set the weight of every holding that has a valuation."""
    weights = portfolio_weights(
        {
            holding.security.ticker: holding.valuation.market_value
            for holding in holdings
            if holding.valuation is not None
        }
    )
    return [replace(holding, weight=weights.get(holding.security.ticker)) for holding in holdings]
