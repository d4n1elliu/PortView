from collections import defaultdict
from datetime import date
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session, contains_eager

from app.models import IncomeKind, IncomePayment, Security
from app.modules.income.schemas import (
    HoldingIncome,
    IncomeAnalytics,
    IncomeComparison,
    IncomeMonth,
    SectorIncome,
)
from app.modules.income.service import payment_years
from app.schemas.common import FRACTION_PLACES, round_decimal
from app.services.holdings import build_holdings
from app.services.ledger_errors import InvalidEntry
from app.services.market_time import market_today
from app.services.portfolio_performance import months_before
from app.services.positions import Position
from app.services.splits import active_splits
from app.services.trades import list_trades_oldest_first


def compare_income(db: Session, ticker: str | None, year: int | None) -> IncomeAnalytics:
    today = market_today()
    if year and year > today.year:
        raise InvalidEntry("Choose the current calendar year or an earlier year.")
    end = today if year is None or year == today.year else date(year, 12, 31)
    previous = months_before(end, 12)
    query = (
        select(IncomePayment)
        .join(IncomePayment.security)
        .options(contains_eager(IncomePayment.security))
        .where(
            IncomePayment.voided_at.is_(None),
            IncomePayment.paid_on.between(date(previous.year, 1, 1), end),
        )
    )
    if ticker:
        query = query.where(Security.ticker == ticker.strip().upper())

    payments = defaultdict(list)
    ids = set()
    for payment in db.scalars(query):
        payments[payment.security.currency].append(payment)
        if payment.paid_on.year == end.year:
            ids.add(payment.security_id)

    positions = {}
    traded = set()
    if ids:
        trades = list_trades_oldest_first(db, up_to=end, security_ids=ids)
        holdings = build_holdings(
            trades, include_closed=True, as_of=end, splits=active_splits(db, ids)
        )
        positions = {h.security.id: h.position for h in holdings}
        traded = {t.security_id for t in trades if t.trade_date > previous}

    years = {today.year, end.year}
    for paid_year in payment_years(db):
        years.update((paid_year, paid_year + 1))
    return IncomeAnalytics(
        years=sorted((y for y in years if 2 <= y <= today.year), reverse=True),
        as_of=end,
        previous_as_of=previous,
        currencies=[
            _compare(currency, rows, end, previous, positions, traded)
            for currency, rows in sorted(payments.items())
            if any(p.paid_on <= previous or p.paid_on.year == end.year for p in rows)
        ],
    )


def _compare(
    currency: str,
    payments: list[IncomePayment],
    end: date,
    previous: date,
    positions: dict[int, Position],
    traded: set[int],
) -> IncomeComparison:
    months = [IncomeMonth(month=i) for i in range(1, end.month + 1)]
    trailing = defaultdict(Decimal)
    by_security = defaultdict(Decimal)
    by_sector = defaultdict(Decimal)
    for payment in payments:
        if payment.paid_on <= previous:
            months[payment.paid_on.month - 1].previous_total += payment.amount
            continue
        trailing[payment.security_id] += payment.amount
        if payment.paid_on.year != end.year:
            continue
        month = months[payment.paid_on.month - 1]
        if payment.kind == IncomeKind.DIVIDEND:
            month.dividends += payment.amount
        else:
            month.distributions += payment.amount
        month.total += payment.amount
        by_security[payment.security] += payment.amount
        by_sector[payment.security.sector] += payment.amount

    total = sum(m.total for m in months)
    prior = sum(m.previous_total for m in months)
    change = total - prior
    holdings = [
        _holding_income(
            security,
            amount,
            total,
            trailing[security.id],
            positions.get(security.id),
            security.id in traded,
        )
        for security, amount in by_security.items()
    ]
    sectors = [
        SectorIncome(
            sector=name, total=amount, share=round_decimal(amount / total, FRACTION_PLACES)
        )
        for name, amount in by_sector.items()
    ]
    return IncomeComparison(
        currency=currency,
        dividends=sum(m.dividends for m in months),
        distributions=sum(m.distributions for m in months),
        total=total,
        previous_total=prior,
        change=change,
        change_fraction=round_decimal(change / prior, FRACTION_PLACES) if prior else None,
        months=months,
        holdings=sorted(holdings, key=lambda row: (-row.total, row.ticker)),
        sectors=sorted(sectors, key=lambda row: (-row.total, row.sector)),
    )


def _holding_income(
    security: Security,
    amount: Decimal,
    total: Decimal,
    trailing: Decimal,
    position: Position | None,
    traded: bool,
) -> HoldingIncome:
    ratio = None
    if position is None or position.oversold_quantity:
        status = "incomplete"
    elif not position.is_open:
        status = "closed"
    elif traded:
        # Whole-position payments cannot be attributed to individual units after a trade.
        status = "traded"
    elif position.cost_basis <= 0:
        status = "incomplete"
    else:
        status = "available"
        ratio = round_decimal(trailing / position.cost_basis, FRACTION_PLACES)
    return HoldingIncome(
        ticker=security.ticker,
        sector=security.sector,
        total=amount,
        share=round_decimal(amount / total, FRACTION_PLACES),
        trailing_income=trailing,
        yield_on_cost=ratio,
        yield_status=status,
    )
