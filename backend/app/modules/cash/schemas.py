from datetime import date, datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from app.domain.imports import RowError
from app.models import CashTransfer, TransferKind
from app.schemas.common import Page
from app.schemas.import_batch import ImportPreviewRow
from app.schemas.ledger import LedgerExportFilters

CashKind = Literal["deposit", "withdrawal", "buy", "sell", "dividend", "distribution"]


class CashWindow(BaseModel):
    as_of: date | None = None
    currency: str | None = Field(None, pattern="^[A-Z]{3}$")
    date_from: date | None = None


class CashQuery(CashWindow):
    transfers_only: bool = False
    kind: CashKind | None = None
    sort: Literal["effective_date", "kind", "reference", "amount", "balance"] = "effective_date"
    order: Literal["asc", "desc"] = "desc"


class CashExportFilters(LedgerExportFilters):
    kind: TransferKind | None = None


class TransferInput(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")
    kind: TransferKind
    effective_date: date
    currency: str = Field(pattern="^[A-Z]{3}$")
    amount: Decimal = Field(gt=0, max_digits=18, decimal_places=2)
    reference: str = Field(default="", max_length=100)


class TransferDetails(TransferInput):
    model_config = ConfigDict(json_schema_serialization_defaults_required=True)


class TransferPreviewRow(ImportPreviewRow):
    transfer: TransferDetails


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
    kind: CashKind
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


class CashClose(BaseModel):
    date: date
    balance: Decimal
    change: Decimal
    entries: int


class CashHistory(BaseModel):
    currencies: list[str]
    as_of: date
    opening_balance: Decimal
    cash_in: Decimal
    cash_out: Decimal
    net_change: Decimal
    closing: CashBalance
    points: list[CashClose]
