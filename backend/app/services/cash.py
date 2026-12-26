from datetime import date
from itertools import groupby

from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.models import CashTransfer, IncomePayment, Security, StockSplit, TransferKind
from app.models.security import DEFAULT_CURRENCY
from app.schemas.cash import CashBalance, CashEntry, CashPage
from app.schemas.common import CENTS, round_decimal
from app.services.ledger_errors import InvalidEntry
from app.services.market_time import market_today
from app.services.positions import EMPTY_POSITION, apply_split, apply_trade
from app.services.splits import active_splits, timeline
from app.services.trades import list_trades_oldest_first


def currencies(db: Session) -> list[str]:
    return sorted(
        {
            DEFAULT_CURRENCY,
            *db.scalars(select(Security.currency).distinct()),
            *db.scalars(select(CashTransfer.currency).distinct()),
        }
    )


def _entries(db: Session, as_of: date) -> tuple[list[CashEntry], set[str]]:
    transfers = db.scalars(
        select(CashTransfer)
        .options(joinedload(CashTransfer.recorded_by))
        .where(CashTransfer.voided_at.is_(None), CashTransfer.effective_date <= as_of)
        .order_by(CashTransfer.id)
    )
    entries, withdrawals = [], []
    for transfer in transfers:
        deposit = transfer.kind == TransferKind.DEPOSIT
        entry = CashEntry(
            id=transfer.id,
            kind=transfer.kind,
            effective_date=transfer.effective_date,
            currency=transfer.currency,
            reference=transfer.reference,
            recorded_by=transfer.recorded_by.name,
            amount=transfer.amount if deposit else -transfer.amount,
        )
        (entries if deposit else withdrawals).append(entry)

    positions = {}
    oversold = set()
    trades = list_trades_oldest_first(db, up_to=as_of)
    splits = (split for split in active_splits(db) if split.effective_date <= as_of)
    for event in timeline(trades, splits):
        position = positions.get(event.security_id, EMPTY_POSITION)
        if isinstance(event, StockSplit):
            positions[event.security_id] = apply_split(position, event)
            continue
        updated, invested = apply_trade(position, event)
        positions[event.security_id] = updated
        if updated.oversold_quantity:
            oversold.add(event.security.currency)
        entries.append(
            CashEntry(
                id=event.id,
                kind=event.side.lower(),
                effective_date=event.trade_date,
                currency=event.security.currency,
                reference=event.security.ticker,
                amount=round_decimal(-invested, CENTS),
            )
        )

    payments = db.scalars(
        select(IncomePayment)
        .options(joinedload(IncomePayment.security))
        .where(IncomePayment.voided_at.is_(None), IncomePayment.paid_on <= as_of)
        .order_by(IncomePayment.id)
    )
    for payment in payments:
        entries.append(
            CashEntry(
                id=payment.id,
                kind=payment.kind,
                effective_date=payment.paid_on,
                currency=payment.security.currency,
                reference=payment.security.ticker,
                amount=payment.amount,
            )
        )

    # A stable sort puts deposits first and withdrawals last on the same day.
    entries.extend(withdrawals)
    entries.sort(key=lambda e: e.effective_date)
    return entries, oversold


def cash_history(db: Session, as_of: date) -> tuple[list[CashEntry], list[CashBalance]]:
    entries, oversold = _entries(db, as_of)
    balances = {}
    for day, activity in groupby(entries, key=lambda e: e.effective_date):
        changed = set()
        for entry in activity:
            currency = entry.currency
            if currency not in balances:
                balances[currency] = CashBalance(currency=currency, oversold=currency in oversold)
            summary = balances[currency]
            changed.add(currency)
            summary.balance += entry.amount
            entry.balance = summary.balance
            if entry.kind == "deposit":
                summary.deposits += entry.amount
            elif entry.kind == "withdrawal":
                summary.withdrawals -= entry.amount
            elif entry.kind in ("buy", "sell"):
                summary.trade_cash += entry.amount
            else:
                summary.income += entry.amount
        for currency in changed:
            summary = balances[currency]
            if summary.balance < 0 and summary.first_shortfall_on is None:
                summary.first_shortfall_on = day
    return entries, [balances[key] for key in sorted(balances)]


def list_cash(
    db: Session,
    as_of: date | None,
    currency: str | None,
    transfers_only: bool,
    limit: int,
    offset: int,
) -> CashPage:
    today = market_today()
    as_of = as_of or today
    if as_of > today:
        raise InvalidEntry("Choose a date on or before today.")
    entries, balances = cash_history(db, as_of)
    matches = [
        e
        for e in reversed(entries)
        if (not currency or e.currency == currency)
        and (not transfers_only or e.kind in ("deposit", "withdrawal"))
    ]
    return CashPage(
        items=matches[offset : offset + limit],
        total=len(matches),
        limit=limit,
        offset=offset,
        balances=balances,
        currencies=currencies(db),
        as_of=as_of,
    )
