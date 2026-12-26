from decimal import ROUND_DOWN, Decimal

from app.schemas.allocation import AllocationRow, SimulatedTrade, Simulation
from app.schemas.common import CENTS, round_decimal
from app.services.positions import ZERO

HUNDRED = Decimal("100.00")


def percent(value: Decimal, total: Decimal) -> Decimal:
    return round_decimal(value * HUNDRED / total, CENTS)


def simulate(
    rows: list[AllocationRow], total: Decimal, cash: Decimal, cash_pct: Decimal
) -> Simulation:
    reserve = round_decimal(total * cash_pct / HUNDRED, CENTS)
    trades = []
    purchases = sales = Decimal("0.00")
    gaps = [
        (total * row.target_pct / HUNDRED - row.value, row)
        for row in rows
        if row.ticker is not None
    ]
    # Fund purchases with sales first, then fill the largest shortfalls from spendable cash.
    for gap, row in sorted(gaps, key=lambda pair: (pair[0] >= 0, -abs(pair[0]), pair[1].ticker)):
        selling = gap < 0
        budget = -gap if selling else min(gap, max(ZERO, cash - reserve))
        units = (budget / row.price).to_integral_value(rounding=ROUND_DOWN)
        if selling:
            units = row.quantity if row.target_pct == 0 else min(units, row.quantity)
        amount = round_decimal(units * row.price, CENTS)
        if amount == ZERO:
            continue
        if selling:
            sales += amount
            cash += amount
        else:
            purchases += amount
            cash -= amount
        projected_units = row.quantity - units if selling else row.quantity + units
        trades.append(
            SimulatedTrade(
                ticker=row.ticker,
                side="SELL" if selling else "BUY",
                units=units,
                price=row.price,
                amount=amount,
                projected_pct=percent(projected_units * row.price, total),
            )
        )
    return Simulation(
        trades=trades,
        purchases=purchases,
        sales=sales,
        projected_cash=cash,
        cash_reserve=reserve,
        projected_cash_pct=percent(cash, total),
    )
