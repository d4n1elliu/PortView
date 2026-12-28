from datetime import date, datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from app.models import IncomeKind, IncomePayment
from app.schemas.common import Page
from app.schemas.import_batch import ImportPreviewRow
from app.schemas.ledger import LedgerExportFilters


class IncomeExportFilters(LedgerExportFilters):
    ticker: str | None = Field(None, min_length=1, max_length=12)
    kind: IncomeKind | None = None


class PaymentQuery(BaseModel):
    ticker: str | None = Field(None, max_length=12)
    year: int | None = Field(None, ge=1, le=9999)
    kind: IncomeKind | None = None
    currency: str | None = Field(None, pattern="^[A-Z]{3}$")
    sort: Literal["paid_on", "ticker", "kind", "amount"] = "paid_on"
    order: Literal["asc", "desc"] = "desc"


class PaymentInput(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")
    ticker: str = Field(min_length=1, max_length=12)
    paid_on: date
    kind: IncomeKind
    amount: Decimal = Field(gt=0, max_digits=18, decimal_places=2)


class VoidPayment(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")
    reason: str = Field(min_length=1, max_length=500)


class PaymentDetails(PaymentInput):
    currency: str


class PaymentRead(PaymentDetails):
    id: int
    recorded_by: str
    import_batch_id: int | None
    import_row: int | None
    voided_at: datetime | None

    @classmethod
    def from_payment(cls, p: IncomePayment):
        return cls(
            id=p.id,
            ticker=p.security.ticker,
            paid_on=p.paid_on,
            kind=p.kind,
            amount=p.amount,
            currency=p.security.currency,
            recorded_by=p.recorded_by.name,
            import_batch_id=p.import_batch_id,
            import_row=p.import_row,
            voided_at=p.voided_at,
        )


class IncomeTotals(BaseModel):
    currency: str
    dividends: Decimal
    distributions: Decimal
    total: Decimal


class PaymentPreviewRow(ImportPreviewRow):
    payment: PaymentDetails


class IncomePreview(BaseModel):
    rows: list[PaymentPreviewRow]
    totals: list[IncomeTotals]
    review: str


class IncomePage(Page[PaymentRead]):
    totals: list[IncomeTotals]
    years: list[int]
    securities: int
    first_date: date | None
    last_date: date | None


class IncomeMonth(BaseModel):
    model_config = ConfigDict(json_schema_serialization_defaults_required=True)

    month: int
    dividends: Decimal = Decimal("0.00")
    distributions: Decimal = Decimal("0.00")
    total: Decimal = Decimal("0.00")
    previous_total: Decimal = Decimal("0.00")


class SectorIncome(BaseModel):
    sector: str
    total: Decimal
    share: Decimal


class HoldingIncome(SectorIncome):
    ticker: str
    trailing_income: Decimal
    yield_on_cost: Decimal | None
    yield_status: Literal["available", "closed", "traded", "incomplete"]


class IncomeComparison(IncomeTotals):
    previous_total: Decimal
    change: Decimal
    change_fraction: Decimal | None
    months: list[IncomeMonth]
    holdings: list[HoldingIncome]
    sectors: list[SectorIncome]


class IncomeAnalytics(BaseModel):
    years: list[int]
    as_of: date
    previous_as_of: date
    currencies: list[IncomeComparison]
