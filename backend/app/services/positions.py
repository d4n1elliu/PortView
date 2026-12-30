"""Weighted average cost for one security, including splits and buy fees."""

from collections.abc import Iterable
from dataclasses import dataclass, replace
from decimal import Decimal

from app.domain.trades import TradeSide
from app.models import StockSplit, Trade
from app.schemas.common import CENTS, round_decimal
from app.services.splits import split_units, timeline

ZERO = Decimal("0")


@dataclass(frozen=True)
class Position:
    """Keep exact execution amounts alongside the cash postings used in reports."""

    quantity: Decimal
    # Cost of the units still held, including buy fees.
    cost_basis: Decimal
    realised_pnl: Decimal
    # Units sold that were never held.
    oversold_quantity: Decimal
    # Each trade posts once in cents. Keep the remaining share of posted cost
    # unrounded through partial sales and splits.
    posted_cost: Decimal = Decimal("0.00")
    trade_cash: Decimal = Decimal("0.00")

    @property
    def reported_cost_basis(self) -> Decimal:
        return round_decimal(self.posted_cost, CENTS)

    @property
    def reported_realised_pnl(self) -> Decimal:
        # Net proceeds less the cost released by sales, including the final cent.
        return self.trade_cash + self.reported_cost_basis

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
        posted = round_decimal(cost, CENTS)
        updated = Position(
            quantity=position.quantity + trade.quantity,
            cost_basis=position.cost_basis + cost,
            realised_pnl=position.realised_pnl,
            oversold_quantity=position.oversold_quantity,
            posted_cost=position.posted_cost + posted,
            trade_cash=position.trade_cash - posted,
        )
        return updated, cost

    # Historical imports can include oversells. Only charge fees on the units held.
    sold = min(trade.quantity, position.quantity)
    fees = trade.fees if sold == trade.quantity else trade.fees * sold / trade.quantity
    proceeds = sold * trade.price - fees
    # Selling everything removes the whole cost, so division leaves no remainder.
    cost_of_sold = position.cost_basis
    remaining_cost = ZERO
    if sold < position.quantity:
        cost_of_sold = position.cost_basis / position.quantity * sold
        remaining_cost = position.posted_cost * (position.quantity - sold) / position.quantity
    updated = Position(
        quantity=position.quantity - sold,
        cost_basis=position.cost_basis - cost_of_sold,
        realised_pnl=position.realised_pnl + (proceeds - cost_of_sold),
        oversold_quantity=position.oversold_quantity + (trade.quantity - sold),
        posted_cost=remaining_cost,
        trade_cash=position.trade_cash + round_decimal(proceeds, CENTS),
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
