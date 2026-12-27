from decimal import Decimal

from pydantic import BaseModel

from app.domain.imports import RowError
from app.domain.trades import ValidatedTrade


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
