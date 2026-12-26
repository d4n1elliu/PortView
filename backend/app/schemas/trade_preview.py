from decimal import Decimal

from pydantic import BaseModel

from app.services.csv_parsing import RowError
from app.services.trade_csv import ValidatedTrade


class PreviewRow(BaseModel):
    trade: ValidatedTrade
    currency: str
    saved_matches: int
    repeats_row: int | None
    selected: bool


class TradePreview(BaseModel):
    rows: list[PreviewRow]
    buys: int
    sells: int
    fees: dict[str, Decimal]
    errors: list[RowError]
    review: str
