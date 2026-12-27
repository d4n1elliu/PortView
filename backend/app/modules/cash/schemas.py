from datetime import date, datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from app.domain.imports import RowError
from app.models import CashTransfer, TransferKind
from app.schemas.common import Page


class TransferInput(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")
    kind: TransferKind
    effective_date: date
    currency: str = Field(pattern="^[A-Z]{3}$")
    amount: Decimal = Field(gt=0, max_digits=18, decimal_places=2)
    reference: str = Field(default="", max_length=100)


class TransferDetails(TransferInput):
    model_config = ConfigDict(json_schema_serialization_defaults_required=True)


class TransferPreviewRow(BaseModel):
    model_config = ConfigDict(json_schema_serialization_defaults_required=True)
    row_number: int
    transfer: TransferDetails
    saved_id: int | None = None
    repeats_row: int | None = None

    @property
    def selected(self) -> bool:
        return self.saved_id is None and self.repeats_row is None


class TransferImpact(BaseModel):
    currency: str
    before: Decimal
    deposits: Decimal
    withdrawals: Decimal
    after: Decimal


class TransferPreview(BaseModel):
    rows: list[TransferPreviewRow]
    balances: list[TransferImpact]
    errors: list[RowError]
    review: str


class ImportedTransfer(TransferDetails):
    model_config = ConfigDict(from_attributes=True)
    id: int
    import_row: int
    voided_at: datetime | None


class VoidTransfer(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")
    reason: str = Field(min_length=1, max_length=500)


class TransferRead(TransferDetails):
    id: int
    recorded_by: str

    @classmethod
    def from_transfer(cls, transfer: CashTransfer):
        return cls(
            id=transfer.id,
            kind=transfer.kind,
            currency=transfer.currency,
            effective_date=transfer.effective_date,
            amount=transfer.amount,
            reference=transfer.reference,
            recorded_by=transfer.recorded_by.name,
        )


class CashEntry(BaseModel):
    model_config = ConfigDict(json_schema_serialization_defaults_required=True)

    id: int
    effective_date: date
    kind: Literal["deposit", "withdrawal", "buy", "sell", "dividend", "distribution"]
    currency: str
    amount: Decimal
    reference: str
    recorded_by: str | None = None
    import_batch_id: int | None = None
    balance: Decimal = Decimal("0.00")


class CashBalance(BaseModel):
    model_config = ConfigDict(json_schema_serialization_defaults_required=True)

    currency: str
    balance: Decimal = Decimal("0.00")
    deposits: Decimal = Decimal("0.00")
    withdrawals: Decimal = Decimal("0.00")
    trade_cash: Decimal = Decimal("0.00")
    income: Decimal = Decimal("0.00")
    first_shortfall_on: date | None = None
    oversold: bool = False


class CashPage(Page[CashEntry]):
    balances: list[CashBalance]
    currencies: list[str]
    as_of: date
