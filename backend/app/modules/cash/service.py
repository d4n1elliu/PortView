from collections import defaultdict
from collections.abc import Iterable
from dataclasses import dataclass
from datetime import UTC, date, datetime
from decimal import Decimal
from itertools import groupby

from sqlalchemy.orm import Session

from app.models import (
    CashTransfer,
    IncomeKind,
    IncomePayment,
    LedgerEvent,
    StockSplit,
    Trade,
    TransferKind,
    User,
)
from app.models.import_batch import ImportKind
from app.modules.cash import repository
from app.modules.cash.schemas import CashBalance, CashEntry, CashPage, TransferInput, TransferRead
from app.modules.income.repository import payments_through
from app.schemas.common import CENTS, round_decimal
from app.services.import_batches import lock_batch
from app.services.ledger_errors import InvalidEntry, LedgerConflict, MissingEntry
from app.services.market_time import market_today
from app.services.positions import EMPTY_POSITION, Position, apply_split, apply_trade
from app.services.securities import lock_securities
from app.services.splits import active_splits, timeline
from app.services.trades import list_trades_oldest_first


@dataclass(frozen=True)
class Oversale:
    trade: Trade
    available: Decimal


@dataclass(frozen=True)
class LedgerActivity:
    entries: list[CashEntry]
    balances: list[CashBalance]
    positions: dict[int, Position]
    oversales: list[Oversale]


def signed_amount(transfer: CashTransfer | TransferInput) -> Decimal:
    return transfer.amount if transfer.kind == TransferKind.DEPOSIT else -transfer.amount


def _entries(
    db: Session,
    as_of: date,
    trades: list[Trade] | None = None,
    splits: list[StockSplit] | None = None,
) -> tuple[list[CashEntry], dict[int, Position], list[Oversale]]:
    entries, withdrawals = [], []
    for transfer in repository.transfers_through(db, as_of):
        deposit = transfer.kind == TransferKind.DEPOSIT
        entry = CashEntry(
            id=transfer.id,
            kind=transfer.kind,
            effective_date=transfer.effective_date,
            currency=transfer.currency,
            reference=transfer.reference,
            recorded_by=transfer.recorded_by.name,
            import_batch_id=transfer.import_batch_id,
            amount=signed_amount(transfer),
        )
        (entries if deposit else withdrawals).append(entry)

    positions = {}
    oversales = []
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
        if updated.oversold_quantity > position.oversold_quantity:
            oversales.append(Oversale(event, position.quantity))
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

    for payment in payments_through(db, as_of):
        entries.append(
            CashEntry(
                id=payment.id,
                kind=payment.kind,
                effective_date=payment.paid_on,
                currency=payment.security.currency,
                reference=payment.security.ticker,
                amount=payment.amount,
                import_batch_id=payment.import_batch_id,
            )
        )

    # A stable sort puts deposits first and withdrawals last on the same day.
    entries.extend(withdrawals)
    entries.sort(key=lambda e: e.effective_date)
    return entries, positions, oversales


def ledger_activity(
    db: Session,
    as_of: date,
    *,
    trades: list[Trade] | None = None,
    splits: list[StockSplit] | None = None,
) -> LedgerActivity:
    entries, positions, oversales = _entries(db, as_of, trades, splits)
    oversold = {sale.trade.security.currency for sale in oversales}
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
    return LedgerActivity(
        entries, [balances[key] for key in sorted(balances)], positions, oversales
    )


def cash_history(
    db: Session,
    as_of: date,
    *,
    trades: list[Trade] | None = None,
    splits: list[StockSplit] | None = None,
) -> tuple[list[CashEntry], list[CashBalance]]:
    activity = ledger_activity(db, as_of, trades=trades, splits=splits)
    return activity.entries, activity.balances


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
        currencies=repository.currencies(db),
        as_of=as_of,
    )


def lock_ledger(db: Session, currencies: set[str]) -> None:
    for currency in sorted(currencies):
        repository.lock_currency(db, currency)
    lock_securities(db, repository.security_ids(db, currencies))


def check_income_removal(db: Session, payments: list[IncomePayment]) -> None:
    if not payments:
        return
    lock_ledger(db, {payment.security.currency for payment in payments})
    ids = {payment.id for payment in payments}
    removed = defaultdict(Decimal)
    entries, _ = cash_history(db, market_today())
    for day, activity in groupby(entries, key=lambda e: e.effective_date):
        closes = {}
        for entry in activity:
            if entry.kind in IncomeKind and entry.id in ids:
                removed[entry.currency] += entry.amount
            closes[entry.currency] = entry.balance
        for currency, balance in closes.items():
            # Allow corrections in incomplete histories, but protect funded daily closes.
            if 0 <= balance < removed[currency]:
                raise LedgerConflict(
                    f"Removing this income would leave a {currency} shortfall of "
                    f"{removed[currency] - balance:.2f} on {day}. Check your cash history first."
                )


def first_shortfall(
    currency: str,
    entries: Iterable[CashEntry],
    adjustments: dict[date, Decimal],
    check_from: date,
) -> tuple[date, str] | None:
    changes = adjustments.copy()
    for entry in entries:
        if entry.currency == currency:
            day = entry.effective_date
            changes[day] = changes.get(day, 0) + entry.amount
    balance = Decimal(0)
    for day in sorted(changes):
        balance += changes[day]
        if day >= check_from and balance < 0:
            message = (
                f"This would leave a {currency} shortfall of {-balance:.2f} on {day}. "
                "Check the date and record any missing deposits first."
            )
            return day, message
    return None


def _check_funds(db: Session, currency: str, effective_date: date, amount: Decimal):
    lock_securities(db, repository.security_ids(db, {currency}))
    entries, _, _ = _entries(db, market_today())
    if issue := first_shortfall(currency, entries, {effective_date: -amount}, effective_date):
        raise LedgerConflict(issue[1])


def record_transfer(db: Session, data: TransferInput, user: User):
    if data.effective_date > market_today():
        raise InvalidEntry("Enter a transfer date on or before today.")
    if data.currency not in repository.currencies(db):
        raise InvalidEntry("Choose a portfolio currency.")
    data.amount = round_decimal(data.amount, CENTS)
    repository.lock_currency(db, data.currency)
    values = data.model_dump()
    if repository.transfer_exists(db, values):
        raise LedgerConflict(
            "This transfer already exists. Use a different reference for a separate transfer."
        )
    if data.kind == TransferKind.WITHDRAWAL:
        _check_funds(db, data.currency, data.effective_date, data.amount)
    transfer = CashTransfer(**values, recorded_by=user)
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
    batch_id = repository.transfer_batch_id(db, transfer_id)
    batch = lock_batch(db, batch_id, ImportKind.CASH) if batch_id else None
    transfer = repository.lock_transfer(db, transfer_id)
    if transfer is None:
        raise MissingEntry("Transfer not found.")
    if transfer.voided_at:
        raise LedgerConflict("This transfer has already been voided.")
    repository.lock_currency(db, transfer.currency)
    if transfer.kind == TransferKind.DEPOSIT:
        _check_funds(db, transfer.currency, transfer.effective_date, transfer.amount)
    transfer.voided_at = datetime.now(UTC)
    before = TransferRead.from_transfer(transfer).model_dump(mode="json")
    if batch:
        batch.revision += 1
        before.update(import_id=batch.id, row=transfer.import_row)
    db.add(
        LedgerEvent(
            actor_id=user.id,
            action="void_cash",
            entity_id=transfer.id,
            reason=reason,
            before=before,
        )
    )
    db.commit()
