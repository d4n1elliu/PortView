"""Work out the position in one security from its trades. Uses no database.

Uses weighted average cost: a buy changes the average cost per unit, and a
sell removes units at the current average.
"""

from collections.abc import Iterable
from dataclasses import dataclass, replace
from decimal import Decimal

from app.models import StockSplit, Trade, TradeSide
from app.services.splits import split_units, timeline

ZERO = Decimal("0")


@dataclass(frozen=True)
class Position:
    """What the fund holds in one security. Values are not rounded."""

    quantity: Decimal
    # Cost of the units still held, including buy fees.
    cost_basis: Decimal
    realised_pnl: Decimal
    # Units sold that were never held.
    oversold_quantity: Decimal

    @property
    def is_open(self) -> bool:
        return self.quantity > ZERO

    @property
    def average_cost(self) -> Decimal | None:
        """None when nothing is held."""
        return self.cost_basis / self.quantity if self.is_open else None


EMPTY_POSITION = Position(ZERO, ZERO, ZERO, ZERO)


def apply_trade(position: Position, trade: Trade) -> tuple[Position, Decimal]:
    """Return the updated position and the cash invested (negative for a sale)."""
    if trade.side == TradeSide.BUY:
        cost = trade.quantity * trade.price + trade.fees
        updated = Position(
            quantity=position.quantity + trade.quantity,
            cost_basis=position.cost_basis + cost,
            realised_pnl=position.realised_pnl,
            oversold_quantity=position.oversold_quantity,
        )
        return updated, cost

    # Historical imports can include oversells. Only charge fees on the units held.
    sold = min(trade.quantity, position.quantity)
    fees = trade.fees if sold == trade.quantity else trade.fees * sold / trade.quantity
    proceeds = sold * trade.price - fees
    # Selling everything removes the whole cost, so division leaves no remainder.
    cost_of_sold = position.cost_basis
    if sold < position.quantity:
        cost_of_sold = position.cost_basis / position.quantity * sold
    updated = Position(
        quantity=position.quantity - sold,
        cost_basis=position.cost_basis - cost_of_sold,
        realised_pnl=position.realised_pnl + (proceeds - cost_of_sold),
        oversold_quantity=position.oversold_quantity + (trade.quantity - sold),
    )
    return updated, -proceeds


def apply_split(position: Position, split: StockSplit) -> Position:
    return replace(position, quantity=split_units(position.quantity, split))


def calculate_position(trades: Iterable[Trade], splits: Iterable[StockSplit] = ()) -> Position:
    """Return the position for one security's trades, given oldest first."""
    position = EMPTY_POSITION
    for event in timeline(trades, splits):
        if isinstance(event, StockSplit):
            position = apply_split(position, event)
        else:
            position, _ = apply_trade(position, event)
    return position
