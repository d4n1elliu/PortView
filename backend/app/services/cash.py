from datetime import UTC, date, datetime
from decimal import Decimal
from itertools import groupby

from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload

from app.models import (
    CashTransfer,
    IncomePayment,
    LedgerEvent,
    Security,
    StockSplit,
    Trade,
    TransferKind,
    User,
)
from app.models.security import DEFAULT_CURRENCY
from app.schemas.cash import CashBalance, CashEntry, CashPage, TransferInput, TransferRead
from app.schemas.common import CENTS, round_decimal
from app.services.ledger_errors import InvalidEntry, LedgerConflict, MissingEntry
from app.services.market_time import market_today
from app.services.positions import EMPTY_POSITION, apply_split, apply_trade
from app.services.securities import lock_securities
from app.services.splits import active_splits, timeline
from app.services.trades import list_trades_oldest_first


def currencies(db: Session) -> list[str]:
    return sorted(
        {
            DEFAULT_CURRENCY,
            *db.scalars(select(Security.currency).where(Security.archived_at.is_(None)).distinct()),
            *db.scalars(select(CashTransfer.currency).distinct()),
        }
    )


def _entries(
    db: Session,
    as_of: date,
    trades: list[Trade] | None = None,
    splits: list[StockSplit] | None = None,
) -> tuple[list[CashEntry], set[str]]:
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
    if trades is None:
        trades = list_trades_oldest_first(db, up_to=as_of)
    if splits is None:
        splits = active_splits(db)
    for event in timeline(
        (t for t in trades if t.trade_date <= as_of),
        (s for s in splits if s.effective_date <= as_of),
    ):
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


def cash_history(
    db: Session,
    as_of: date,
    *,
    trades: list[Trade] | None = None,
    splits: list[StockSplit] | None = None,
) -> tuple[list[CashEntry], list[CashBalance]]:
    entries, oversold = _entries(db, as_of, trades, splits)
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


def _lock_currency(db: Session, currency: str):
    # A currency can have transfers before its first security or trade exists.
    db.execute(select(func.pg_advisory_xact_lock(func.hashtext("portview.cash." + currency))))


def _check_funds(db: Session, currency: str, effective_date: date, amount: Decimal):
    ids = set(
        db.scalars(
            select(Security.id).where(Security.currency == currency, Security.archived_at.is_(None))
        )
    )
    lock_securities(db, ids)
    entries, _ = _entries(db, market_today())
    changes = {effective_date: -amount}
    for entry in entries:
        if entry.currency == currency:
            day = entry.effective_date
            changes[day] = changes.get(day, 0) + entry.amount
    balance = Decimal(0)
    for day in sorted(changes):
        balance += changes[day]
        if day >= effective_date and balance < 0:
            raise LedgerConflict(
                f"This would leave a {currency} shortfall of {-balance:.2f} on {day}. "
                "Check the date and record any missing deposits first."
            )


def record_transfer(db: Session, data: TransferInput, user: User):
    if data.effective_date > market_today():
        raise InvalidEntry("Enter a transfer date on or before today.")
    if data.currency not in currencies(db):
        raise InvalidEntry("Choose a portfolio currency.")
    data.amount = round_decimal(data.amount, CENTS)
    _lock_currency(db, data.currency)
    duplicate = db.scalar(select(CashTransfer.id).filter_by(**data.model_dump(), voided_at=None))
    if duplicate:
        raise LedgerConflict(
            "This transfer already exists. Use a different reference for a separate transfer."
        )
    if data.kind == TransferKind.WITHDRAWAL:
        _check_funds(db, data.currency, data.effective_date, data.amount)
    transfer = CashTransfer(**data.model_dump(), recorded_by=user)
    db.add(transfer)
    db.flush()
    result = TransferRead.from_transfer(transfer)
    db.add(
        LedgerEvent(
            actor_id=user.id,
            action=data.kind,
            entity_id=transfer.id,
            after=result.model_dump(mode="json"),
        )
    )
    db.commit()
    return result


def void_transfer(db: Session, transfer_id: int, reason: str, user: User):
    transfer = db.get(CashTransfer, transfer_id, with_for_update=True, populate_existing=True)
    if transfer is None:
        raise MissingEntry("Transfer not found.")
    if transfer.voided_at:
        raise LedgerConflict("This transfer has already been voided.")
    _lock_currency(db, transfer.currency)
    if transfer.kind == TransferKind.DEPOSIT:
        _check_funds(db, transfer.currency, transfer.effective_date, transfer.amount)
    transfer.voided_at = datetime.now(UTC)
    db.add(
        LedgerEvent(
            actor_id=user.id,
            action="void_cash",
            entity_id=transfer.id,
            reason=reason,
            before=TransferRead.from_transfer(transfer).model_dump(mode="json"),
        )
    )
    db.commit()
