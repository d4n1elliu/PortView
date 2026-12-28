from datetime import UTC, date, datetime
from decimal import Decimal

from sqlalchemy.orm import Session

from app.domain.trades import TradeSide
from app.models import IncomeKind, IncomePayment, LedgerEvent, Trade, User
from app.models.import_batch import ImportKind
from app.modules.cash.service import check_income_removal
from app.modules.income import repository
from app.modules.income.schemas import (
    IncomePage,
    IncomeTotals,
    PaymentInput,
    PaymentQuery,
    PaymentRead,
)
from app.services.import_batches import lock_batch
from app.services.ledger_errors import InvalidEntry, LedgerConflict, MissingEntry
from app.services.market_time import market_today
from app.services.securities import find_by_ticker
from app.services.trades import first_purchase_dates


def check_income_history(db: Session, security_ids: set[int], trades: list[Trade]) -> None:
    first_purchase = {}
    for trade in trades:
        if trade.side == TradeSide.BUY:
            first_purchase[trade.security_id] = min(
                first_purchase.get(trade.security_id, date.max), trade.trade_date
            )
    for security_id, ticker, paid_on in repository.first_payment_dates(db, security_ids):
        if first_purchase.get(security_id, date.max) > paid_on:
            raise LedgerConflict(
                f"This would leave {ticker} income on {paid_on} without an earlier purchase. Review the payment first.",
            )


def add_to_totals(
    totals: dict[str, IncomeTotals], currency: str, kind: str, amount: Decimal
) -> None:
    if currency not in totals:
        totals[currency] = IncomeTotals(currency=currency, dividends=0, distributions=0, total=0)
    summary = totals[currency]
    if kind == IncomeKind.DIVIDEND:
        summary.dividends += amount
    else:
        summary.distributions += amount
    summary.total += amount


def list_income(db: Session, query: PaymentQuery, limit: int, offset: int) -> IncomePage:
    payments, groups = repository.payment_page(db, query, limit, offset)
    return IncomePage(
        items=[PaymentRead.from_payment(payment) for payment in payments],
        total=sum(group.payments for group in groups),
        securities=sum(group.securities for group in groups),
        first_date=min((group.first_date for group in groups), default=None),
        last_date=max((group.last_date for group in groups), default=None),
        limit=limit,
        offset=offset,
        totals=[
            IncomeTotals(
                currency=group.currency,
                dividends=group.dividends or 0,
                distributions=group.distributions or 0,
                total=group.total,
            )
            for group in groups
        ],
        years=repository.payment_years(db),
    )


def record_payment(db: Session, data: PaymentInput, user: User) -> PaymentRead:
    if data.paid_on > market_today():
        raise InvalidEntry("Enter a payment date on or before today.")
    security = find_by_ticker(db, data.ticker, lock=True)
    if security is None:
        raise InvalidEntry("Choose a known ticker.")
    first = first_purchase_dates(db, {security.id}).get(security.id)
    if first is None or first > data.paid_on:
        raise InvalidEntry("Record a purchase of this security on or before the payment date.")
    if repository.payment_exists(db, security.id, data.paid_on, data.kind, data.amount):
        raise LedgerConflict("This payment has already been recorded.")
    payment = IncomePayment(
        security=security,
        paid_on=data.paid_on,
        kind=data.kind,
        amount=data.amount,
        recorded_by=user,
    )
    db.add(payment)
    db.flush()
    result = PaymentRead.from_payment(payment)
    db.add(
        LedgerEvent(
            actor_id=user.id,
            action="income",
            entity_id=payment.id,
            after=result.model_dump(mode="json", exclude_none=True),
        )
    )
    db.commit()
    return result


def void_payment(db: Session, payment_id: int, reason: str, user: User) -> None:
    batch_id = repository.payment_batch_id(db, payment_id)
    batch = lock_batch(db, batch_id, ImportKind.INCOME) if batch_id else None
    payment = repository.lock_payment(db, payment_id)
    if payment is None:
        raise MissingEntry("Payment not found.")
    if payment.voided_at:
        raise LedgerConflict("This payment has already been voided.")
    check_income_removal(db, [payment])
    before = PaymentRead.from_payment(payment).model_dump(mode="json", exclude_none=True)
    if batch:
        batch.revision += 1
    payment.voided_at = datetime.now(UTC)
    db.add(
        LedgerEvent(
            actor_id=user.id,
            action="void_income",
            entity_id=payment.id,
            reason=reason,
            before=before,
        )
    )
    db.commit()
