from collections.abc import Iterable
from datetime import date
from decimal import Decimal

from sqlalchemy import ColumnElement, Row, func, select
from sqlalchemy.orm import Session, contains_eager, joinedload

from app.models import IncomeKind, IncomePayment, Security


def _active(
    *, start: date | None = None, end: date | None = None, ticker: str | None = None
) -> ColumnElement[bool]:
    condition = IncomePayment.voided_at.is_(None)
    if start is not None:
        condition &= IncomePayment.paid_on >= start
    if end is not None:
        condition &= IncomePayment.paid_on <= end
    if ticker:
        condition &= Security.ticker == ticker.strip().upper()
    return condition


def payment_years(db: Session) -> list[int]:
    paid_year = func.extract("year", IncomePayment.paid_on)
    years = db.scalars(select(paid_year).distinct().where(_active()).order_by(paid_year.desc()))
    return [int(y) for y in years]


def payment_page(
    db: Session, ticker: str | None, year: int | None, limit: int, offset: int
) -> tuple[Iterable[IncomePayment], Iterable[Row[str, str, Decimal, int]]]:
    matches = _active(
        start=date(year, 1, 1) if year else None,
        end=date(year, 12, 31) if year else None,
        ticker=ticker,
    )
    groups = db.execute(
        select(Security.currency, IncomePayment.kind, func.sum(IncomePayment.amount), func.count())
        .join(IncomePayment.security)
        .where(matches)
        .group_by(Security.currency, IncomePayment.kind)
        .order_by(Security.currency)
    ).all()
    payments = db.scalars(
        select(IncomePayment)
        .join(IncomePayment.security)
        .options(contains_eager(IncomePayment.security), joinedload(IncomePayment.recorded_by))
        .where(matches)
        .order_by(IncomePayment.paid_on.desc(), IncomePayment.id.desc())
        .limit(limit)
        .offset(offset)
    )
    return payments, groups


def payment_rows(
    db: Session, start: date | None, end: date, currency: str | None, ticker: str | None
) -> Iterable[Row[str, date, str, Decimal, str]]:
    query = (
        select(
            Security.ticker,
            IncomePayment.paid_on,
            IncomePayment.kind,
            IncomePayment.amount,
            Security.currency,
        )
        .join(IncomePayment.security)
        .where(_active(start=start, end=end, ticker=ticker))
        .order_by(IncomePayment.paid_on, IncomePayment.id)
    )
    if currency is not None:
        query = query.where(Security.currency == currency)
    return db.execute(query.execution_options(yield_per=500))


def payments_through(
    db: Session, end: date, *, start: date | None = None, ticker: str | None = None
) -> Iterable[IncomePayment]:
    return db.scalars(
        select(IncomePayment)
        .join(IncomePayment.security)
        .options(contains_eager(IncomePayment.security))
        .where(_active(start=start, end=end, ticker=ticker))
        .order_by(IncomePayment.id)
    )


def income_by_security(db: Session, as_of: date) -> dict[int, Decimal]:
    query = (
        select(IncomePayment.security_id, func.sum(IncomePayment.amount))
        .where(_active(end=as_of))
        .group_by(IncomePayment.security_id)
    )
    return dict(db.execute(query).all())


def daily_income_by_security(
    db: Session, as_of: date, currency: str | None
) -> Iterable[Row[int, str, date, Decimal]]:
    query = (
        select(
            IncomePayment.security_id,
            Security.ticker,
            IncomePayment.paid_on,
            func.sum(IncomePayment.amount),
        )
        .join(IncomePayment.security)
        .where(_active(end=as_of))
        .group_by(IncomePayment.security_id, Security.ticker, IncomePayment.paid_on)
    )
    if currency is not None:
        query = query.where(Security.currency == currency)
    return db.execute(query).all()


def first_payment_dates(db: Session, security_ids: set[int]) -> Iterable[Row[int, str, date]]:
    return db.execute(
        select(IncomePayment.security_id, Security.ticker, func.min(IncomePayment.paid_on))
        .join(IncomePayment.security)
        .where(_active(), IncomePayment.security_id.in_(security_ids))
        .group_by(IncomePayment.security_id, Security.ticker)
    )


def payment_exists(
    db: Session, security_id: int, paid_on: date, kind: IncomeKind, amount: Decimal
) -> bool:
    match = select(IncomePayment.id).where(
        _active(),
        IncomePayment.security_id == security_id,
        IncomePayment.paid_on == paid_on,
        IncomePayment.kind == kind,
        IncomePayment.amount == amount,
    )
    return db.scalar(match) is not None


def lock_payment(db: Session, payment_id: int) -> IncomePayment | None:
    return db.get(IncomePayment, payment_id, with_for_update=True, populate_existing=True)


def payment_batch_id(db: Session, payment_id: int) -> int | None:
    return db.scalar(select(IncomePayment.import_batch_id).where(IncomePayment.id == payment_id))


def batch_payments(db: Session, batch_id: int) -> list[IncomePayment]:
    query = (
        select(IncomePayment)
        .where(IncomePayment.import_batch_id == batch_id)
        .options(joinedload(IncomePayment.security), joinedload(IncomePayment.recorded_by))
        .order_by(IncomePayment.import_row)
        .execution_options(populate_existing=True)
    )
    return list(db.scalars(query))


def payment_keys(db: Session, security_ids: set[int]) -> dict[tuple, int]:
    query = select(
        IncomePayment.security_id,
        IncomePayment.paid_on,
        IncomePayment.kind,
        IncomePayment.amount,
        IncomePayment.id,
    ).where(_active(), IncomePayment.security_id.in_(security_ids))
    return {
        (security_id, paid_on, kind, amount): payment_id
        for security_id, paid_on, kind, amount, payment_id in db.execute(query)
    }
