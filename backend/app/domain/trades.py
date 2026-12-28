from dataclasses import dataclass
from datetime import date
from decimal import Decimal
from enum import StrEnum


class TradeSide(StrEnum):
    """The two directions a trade can have.

    Use these instead of typing "BUY" or "SELL" by hand, for example
    Trade(side=TradeSide.BUY). Each member is also a plain string.
    """

    BUY = "BUY"
    SELL = "SELL"


class TradeSort(StrEnum):
    """The columns a list of trades can be ordered by."""

    TRADE_DATE = "trade_date"
    TICKER = "ticker"
    SIDE = "side"
    QUANTITY = "quantity"
    PRICE = "price"
    GROSS = "gross"
    FEES = "fees"


@dataclass(frozen=True)
class ValidatedTrade:
    """A row that passed every check, with its values converted from text."""

    row_number: int
    trade_date: date
    ticker: str
    side: TradeSide
    quantity: Decimal
    price: Decimal
    fees: Decimal
