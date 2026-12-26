from datetime import date
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, Field

from app.models import IncomeKind, IncomePayment
from app.schemas.common import Page


class PaymentInput(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")
    ticker: str = Field(min_length=1, max_length=12)
    paid_on: date
    kind: IncomeKind
    amount: Decimal = Field(gt=0, max_digits=18, decimal_places=2)


class VoidPayment(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")
    reason: str = Field(min_length=1, max_length=500)


class PaymentRead(PaymentInput):
    id: int
    currency: str
    recorded_by: str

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
        )


class IncomeTotals(BaseModel):
    currency: str
    dividends: Decimal
    distributions: Decimal
    total: Decimal


class IncomePage(Page[PaymentRead]):
    totals: list[IncomeTotals]
    years: list[int]
