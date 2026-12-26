from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field

from app.models import LedgerEvent


class Change(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")
    revision: int = Field(ge=1)
    reason: str = Field(min_length=1, max_length=500)


class Correction(Change):
    ticker: str
    trade_date: str
    side: str
    quantity: str
    price: str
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
