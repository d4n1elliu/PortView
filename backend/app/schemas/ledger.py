from datetime import datetime
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, Field

from app.models import LedgerEvent


class Change(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")
    revision: int = Field(ge=1)
    reason: str = Field(min_length=1, max_length=500)


class TradeInput(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid", str_max_length=64)
    ticker: str
    trade_date: str
    side: str
    quantity: str
    price: str
    fees: str = "0"


class EntryPreview(BaseModel):
    currency: str
    gross: Decimal
    cash_change: Decimal
    saved_matches: int
    review: str


class ConfirmTrade(TradeInput):
    review: str = Field(min_length=64, max_length=64)
    allow_match: bool = Field(False, strict=True)


class Correction(TradeInput, Change):
    fees: str
    allow_match: bool = False


class EventRead(BaseModel):
    id: int
    actor: str
    action: str
    entity_id: int
    reason: str | None
    created_at: datetime
    before: dict | None
    after: dict | None

    @classmethod
    def from_event(cls, event: LedgerEvent):
        return cls(
            id=event.id,
            actor=event.actor.name,
            action=event.action,
            entity_id=event.entity_id,
            reason=event.reason,
            created_at=event.created_at,
            before=event.before,
            after=event.after,
        )
