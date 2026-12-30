from __future__ import annotations

from datetime import date
from decimal import Decimal
from typing import TYPE_CHECKING

from pydantic import BaseModel

from app.domain.pricing import PriceStatus
from app.schemas.common import CENTS, FRACTION_PLACES, round_decimal, round_optional

if TYPE_CHECKING:
    from app.services.holdings import Holding
    from app.services.valuation import Valuation

UNIT_COST_PLACES = Decimal("0.000001")


class HoldingRead(BaseModel):
    """The position in one security.

    Decimals are sent as JSON strings to keep precision. Money is rounded to
    cents, and average cost, returns and weight to six decimal places.
    Day change is the split-adjusted price return from the prior weekday, as a
    fraction. Weight is the share of priced holdings in the same currency.
    """

    ticker: str
    security_name: str
    sector: str
    asset_class: str
    currency: str
    quantity: Decimal
    # None when nothing is held.
    average_cost: Decimal | None
    cost_basis: Decimal
    realised_pnl: Decimal
    cash_income: Decimal
    # Units sold that were never held. Zero unless the trades are wrong.
    oversold_quantity: Decimal
    price_status: PriceStatus | None
    # The fields below are None when the position is closed or has no stored price.
    last_price: Decimal | None
    price_date: date | None
    previous_price_date: date | None
    day_change: Decimal | None
    market_value: Decimal | None
    unrealised_pnl: Decimal | None
    # Fractions, such as 0.0886 for 8.86%.
    unrealised_return: Decimal | None
    weight: Decimal | None

    @classmethod
    def from_holding(cls, holding: Holding) -> HoldingRead:
        security, position, valuation = holding.security, holding.position, holding.valuation
        average_cost = position.average_cost
        return cls(
            ticker=security.ticker,
            security_name=security.name,
            sector=security.sector,
            asset_class=security.asset_class,
            currency=security.currency,
            quantity=position.quantity,
            average_cost=round_optional(average_cost, UNIT_COST_PLACES),
            cost_basis=position.reported_cost_basis,
            cash_income=round_decimal(holding.cash_income, CENTS),
            realised_pnl=position.reported_realised_pnl,
            oversold_quantity=position.oversold_quantity,
            price_status=holding.price_status,
            previous_price_date=holding.previous_price_date,
            day_change=round_optional(holding.day_change, FRACTION_PLACES),
            weight=round_optional(holding.weight, FRACTION_PLACES),
            **_valuation_fields(valuation, position.reported_cost_basis),
        )


def _valuation_fields(
    valuation: Valuation | None, cost_basis: Decimal
) -> dict[str, Decimal | date | None]:
    """The price and valuation fields of the response, rounded."""
    if valuation is None:
        return dict.fromkeys(
            ("last_price", "price_date", "market_value", "unrealised_pnl", "unrealised_return")
        )
    market_value = round_decimal(valuation.market_value, CENTS)
    pnl = market_value - cost_basis
    return {
        "last_price": valuation.last_price,
        "price_date": valuation.price_date,
        "market_value": market_value,
        "unrealised_pnl": pnl,
        "unrealised_return": round_decimal(pnl / cost_basis, FRACTION_PLACES)
        if cost_basis
        else None,
    }
