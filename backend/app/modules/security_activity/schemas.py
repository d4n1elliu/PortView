from datetime import datetime
from enum import StrEnum
from uuid import UUID

from pydantic import BaseModel, ConfigDict

from app.models import ActivityKind, AuthMethod
from app.schemas.common import Page


class ActivityFilter(StrEnum):
    SIGN_INS = "sign_ins"
    FAILED_SIGN_INS = "failed_sign_ins"
    PASSWORDS = "passwords"
    PASSKEYS = "passkeys"
    RECOVERY_CODES = "recovery_codes"
    SESSIONS = "sessions"


class SecurityEventRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    created_at: datetime
    kind: ActivityKind
    method: AuthMethod | None
    client_label: str
    sessions_ended: int
    new_browser: bool


class SecurityActivityPage(Page[SecurityEventRead]):
    available: bool
