from datetime import UTC, date, datetime

from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload

from app.domain.trades import TradeSide
from app.models import IncomeKind, IncomePayment, LedgerEvent, Security, Trade, User
from app.modules.income.schemas import IncomePage, IncomeTotals, PaymentInput, PaymentRead
from app.services.ledger_errors import InvalidEntry, LedgerConflict, MissingEntry
from app.services.market_time import market_today
from app.services.securities import find_by_ticker, lock_securities
from app.services.trades import active_trade


def income_by_security(db: Session, as_of: date):
    query = (
        select(IncomePayment.security_id, func.sum(IncomePayment.amount))
        .where(IncomePayment.voided_at.is_(None), IncomePayment.paid_on <= as_of)
        .group_by(IncomePayment.security_id)
    )
    return dict(db.execute(query).all())


def check_income_history(db: Session, ids: set[int], trades: list[Trade]):
    payments = db.execute(
        select(IncomePayment.security_id, func.min(IncomePayment.paid_on))
        .where(IncomePayment.voided_at.is_(None), IncomePayment.security_id.in_(ids))
        .group_by(IncomePayment.security_id)
    )
    first = {}
    for t in trades:
        if t.side == TradeSide.BUY:
            first[t.security_id] = min(first.get(t.security_id, t.trade_date), t.trade_date)
    for security_id, paid_on in payments:
        if first.get(security_id, date.max) > paid_on:
            ticker = db.get(Security, security_id).ticker
            raise LedgerConflict(
                f"This would leave {ticker} income on {paid_on} without an earlier purchase. Review the payment first.",
            )


def payment_years(db: Session) -> list[int]:
    paid_year = func.extract("year", IncomePayment.paid_on)
    years = db.scalars(
        select(paid_year)
        .distinct()
        .where(IncomePayment.voided_at.is_(None))
        .order_by(paid_year.desc())
    )
    return [int(y) for y in years]


def list_income(db: Session, ticker: str | None, year: int | None, limit: int, offset: int):
    filters = [IncomePayment.voided_at.is_(None)]
    if ticker:
        filters.append(Security.ticker == ticker.strip().upper())
    if year:
        filters.append(IncomePayment.paid_on.between(date(year, 1, 1), date(year, 12, 31)))
    groups = db.execute(
        select(Security.currency, IncomePayment.kind, func.sum(IncomePayment.amount), func.count())
        .join(IncomePayment.security)
        .where(*filters)
        .group_by(Security.currency, IncomePayment.kind)
        .order_by(Security.currency)
    )
    totals = {}
    count = 0
    for currency, kind, amount, rows in groups:
        count += rows
        summary = totals.setdefault(
            currency, IncomeTotals(currency=currency, dividends=0, distributions=0, total=0)
        )
        if kind == IncomeKind.DIVIDEND:
            summary.dividends += amount
        else:
            summary.distributions += amount
        summary.total += amount
    query = (
        select(IncomePayment)
        .join(IncomePayment.security)
        .options(joinedload(IncomePayment.security), joinedload(IncomePayment.recorded_by))
        .where(*filters)
        .order_by(IncomePayment.paid_on.desc(), IncomePayment.id.desc())
    )
    items = [PaymentRead.from_payment(row) for row in db.scalars(query.limit(limit).offset(offset))]
    return IncomePage(
        items=items,
        total=count,
        limit=limit,
        offset=offset,
        totals=list(totals.values()),
        years=payment_years(db),
    )


def record_payment(db: Session, data: PaymentInput, user: User):
    if data.paid_on > market_today():
        raise InvalidEntry("Enter a payment date on or before today.")
    security = find_by_ticker(db, data.ticker, lock=True)
    if security is None:
        raise InvalidEntry("Choose a known ticker.")
    purchase = db.scalar(
        select(Trade.id)
        .where(
            Trade.security_id == security.id,
            active_trade(),
            Trade.side == TradeSide.BUY,
            Trade.trade_date <= data.paid_on,
        )
        .limit(1)
    )
    if not purchase:
        raise InvalidEntry("Record a purchase of this security on or before the payment date.")
    duplicate = db.scalar(
        select(IncomePayment.id).where(
            IncomePayment.security_id == security.id,
            IncomePayment.voided_at.is_(None),
            IncomePayment.amount == data.amount,
            IncomePayment.kind == data.kind,
            IncomePayment.paid_on == data.paid_on,
        )
    )
    if duplicate:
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
            after=result.model_dump(mode="json"),
        )
    )
    db.commit()
    return result


def void_payment(db: Session, payment_id: int, reason: str, user: User):
    payment = db.get(IncomePayment, payment_id, with_for_update=True, populate_existing=True)
    if not payment:
        raise MissingEntry("Payment not found.")
    if payment.voided_at:
        raise LedgerConflict("This payment has already been voided.")
    lock_securities(db, {payment.security_id})
    payment.voided_at = datetime.now(UTC)
    db.add(
        LedgerEvent(
            actor_id=user.id,
            action="void_income",
            entity_id=payment.id,
            reason=reason,
            before=PaymentRead.from_payment(payment).model_dump(mode="json"),
        )
    )
    db.commit()
