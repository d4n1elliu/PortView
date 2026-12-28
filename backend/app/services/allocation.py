from dataclasses import dataclass
from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import distinct_on, insert
from sqlalchemy.orm import Session

from app.domain.pricing import price_status
from app.models import AllocationPlan, LedgerEvent, Price, Security, StockSplit, User
from app.modules.cash.repository import currencies
from app.modules.cash.schemas import CashBalance
from app.modules.cash.service import cash_history
from app.portfolio_scope import current_owner
from app.schemas.allocation import AllocationReport, AllocationRow, PlanInput, Target
from app.schemas.common import CENTS, round_decimal
from app.services.holdings import Holding, build_holdings
from app.services.ledger_errors import InvalidEntry, LedgerConflict
from app.services.market_time import market_today
from app.services.positions import ZERO
from app.services.prices import latest_prices
from app.services.rebalancing import HUNDRED, percent, simulate
from app.services.securities import lock_securities
from app.services.splits import active_splits, by_ticker, price_in_units
from app.services.trades import list_trades_oldest_first

CONFLICT = "Targets changed since you opened this page. Reload before editing again."


def _current(db: Session, currency: str) -> AllocationPlan | None:
    return db.scalar(
        select(AllocationPlan)
        .where(AllocationPlan.currency == currency)
        .order_by(AllocationPlan.revision.desc())
        .limit(1)
    )


def _settings(currency: str, saved: AllocationPlan | None) -> PlanInput:
    if not saved:
        return PlanInput(
            currency=currency, revision=0, targets=[], drift_limit_pp=5, concentration_limit_pct=25
        )
    return PlanInput(
        currency=currency,
        revision=saved.revision,
        targets=[Target(ticker=t, percent=p) for t, p in saved.targets.items()],
        drift_limit_pp=saved.drift_limit_pp,
        concentration_limit_pct=saved.concentration_limit_pct,
    )


def _weights(plan: PlanInput, tickers: set[str]) -> dict[str, Decimal]:
    weights = {}
    for target in plan.targets:
        ticker = target.ticker.upper()
        if ticker not in tickers:
            raise InvalidEntry(f"Choose a security traded in {plan.currency} instead of {ticker}.")
        if ticker in weights:
            raise InvalidEntry(f"Enter only one target for {ticker}.")
        weights[ticker] = round_decimal(target.percent, CENTS)
    if sum(weights.values(), ZERO) > HUNDRED:
        raise InvalidEntry("Security targets cannot exceed 100% in total.")
    return {t: v for t, v in weights.items() if v > ZERO}


def _snapshot(plan: AllocationPlan) -> dict:
    return {
        "currency": plan.currency,
        "revision": plan.revision,
        "drift_limit_pp": str(plan.drift_limit_pp),
        "concentration_limit_pct": str(plan.concentration_limit_pct),
        "cash_pct": str(HUNDRED - sum(map(Decimal, plan.targets.values()), ZERO)),
        **{f"{ticker} (%)": pct for ticker, pct in plan.targets.items()},
    }


def _save(
    db: Session,
    plan: PlanInput,
    weights: dict[str, Decimal],
    previous: AllocationPlan | None,
    user: User,
) -> AllocationPlan:
    targets = {ticker: f"{pct:.2f}" for ticker, pct in sorted(weights.items())}
    if (
        previous
        and previous.targets == targets
        and previous.drift_limit_pp == plan.drift_limit_pp
        and previous.concentration_limit_pct == plan.concentration_limit_pct
    ):
        raise LedgerConflict("These targets are already saved.")
    saved = db.scalar(
        insert(AllocationPlan)
        .values(
            portfolio_owner_id=current_owner(db),
            currency=plan.currency,
            revision=plan.revision + 1,
            targets=targets,
            drift_limit_pp=plan.drift_limit_pp,
            concentration_limit_pct=plan.concentration_limit_pct,
            recorded_by_id=user.id,
        )
        .on_conflict_do_nothing(constraint="uq_allocation_revision")
        .returning(AllocationPlan)
    )
    if saved is None:
        raise LedgerConflict(CONFLICT)
    db.add(
        LedgerEvent(
            actor_id=user.id,
            action="allocation",
            entity_id=saved.id,
            before=_snapshot(previous) if previous else None,
            after=_snapshot(saved),
        )
    )
    return saved


@dataclass(frozen=True)
class AllocationData:
    today: date
    last_trade_on: date | None
    holdings: list[Holding]
    balances: list[CashBalance]
    prices: dict[str, Price]
    actions: dict[str, list[StockSplit]]


def allocation_data(db: Session, *, as_of: date | None = None) -> AllocationData:
    today = as_of or market_today()
    trades = list_trades_oldest_first(db, up_to=today)
    splits = active_splits(db)
    prices = latest_prices(db, today)
    holdings = build_holdings(trades, True, prices, as_of=today, splits=splits)
    _, balances = cash_history(db, today, trades=trades, splits=splits)
    return AllocationData(
        today,
        trades[-1].trade_date if trades else None,
        holdings,
        balances,
        prices,
        by_ticker(splits),
    )


def _security_rows(
    data: AllocationData, currency: str, weights: dict[str, Decimal], has_targets: bool
) -> list[AllocationRow]:
    held = {
        h.security.ticker: h.position.quantity
        for h in data.holdings
        if h.security.currency == currency and h.position.is_open
    }
    rows = []
    for ticker in sorted(held.keys() | weights.keys()):
        price = data.prices.get(ticker)
        quantity = held.get(ticker, ZERO)
        day = price.price_date if price else None
        status = price_status(day, data.today)
        close = price_in_units(price, data.today, data.actions.get(ticker, ())) if price else None
        if not close or close <= ZERO:
            close = None
            status = "missing"
        value = round_decimal(quantity * close, CENTS) if close else (None if quantity else ZERO)
        rows.append(
            AllocationRow(
                ticker=ticker,
                quantity=quantity,
                price=close,
                price_date=day,
                price_status=status,
                value=value,
                target_pct=weights.get(ticker, ZERO) if has_targets else None,
            )
        )
    return rows


def _allocation_rows(
    data: AllocationData,
    plan: PlanInput,
    weights: dict[str, Decimal],
    balance: CashBalance | None,
    has_targets: bool,
) -> tuple[list[AllocationRow], Decimal | None]:
    rows = _security_rows(data, plan.currency, weights, has_targets)
    cash = balance.balance if balance else Decimal("0.00")
    if balance and (balance.first_shortfall_on or balance.oversold):
        cash = None
    cash_pct = HUNDRED - sum(weights.values(), ZERO)
    rows.append(
        AllocationRow(ticker=None, value=cash, target_pct=cash_pct if has_targets else None)
    )
    total = None if any(r.value is None for r in rows) else sum((r.value for r in rows), ZERO)
    if total:
        for row in rows:
            row.weight_pct = percent(row.value, total)
            row.concentrated = (
                row.ticker is not None and row.weight_pct > plan.concentration_limit_pct
            )
            if row.target_pct is not None:
                row.drift_pp = row.weight_pct - row.target_pct
                row.outside_limit = abs(row.drift_pp) >= plan.drift_limit_pp
    return rows, total


def latest_plans(db: Session, *, before: datetime | None = None) -> dict[str, AllocationPlan]:
    query = select(AllocationPlan)
    if before is not None:
        query = query.where(AllocationPlan.created_at < before)
    plans = db.scalars(
        query.ext(distinct_on(AllocationPlan.currency)).order_by(
            AllocationPlan.currency, AllocationPlan.revision.desc()
        )
    )
    return {plan.currency: plan for plan in plans}


def saved_allocation_rows(
    data: AllocationData, balance: CashBalance, saved: AllocationPlan | None
) -> tuple[PlanInput, list[AllocationRow], Decimal | None]:
    plan = _settings(balance.currency, saved)
    weights = {t.ticker: t.percent for t in plan.targets}
    rows, total = _allocation_rows(data, plan, weights, balance, saved is not None)
    return plan, rows, total


def allocation(
    db: Session, currency: str, draft: PlanInput | None = None, save_as: User | None = None
) -> AllocationReport:
    choices = currencies(db)
    if currency not in choices:
        raise InvalidEntry("Choose a portfolio currency.")
    catalogue = (
        select(Security.ticker, Security.id, Security.sector)
        .where(Security.currency == currency, Security.archived_at.is_(None))
        .order_by(Security.ticker)
    )
    securities = {row.ticker: row for row in db.execute(catalogue)}
    saved = _current(db, currency)
    if draft and draft.revision != (saved.revision if saved else 0):
        raise LedgerConflict(CONFLICT)
    plan = draft or _settings(currency, saved)
    weights = _weights(plan, set(securities))
    if save_as:
        lock_securities(db, {securities[ticker].id for ticker in weights})
        saved = _save(db, plan, weights, saved, save_as)
        plan = _settings(currency, saved)
    has_targets = draft is not None or saved is not None
    data = allocation_data(db)
    balance = next((b for b in data.balances if b.currency == currency), None)
    warnings = []
    if balance and balance.first_shortfall_on:
        warnings.append(
            f"Cash fell below zero on {balance.first_shortfall_on}. Check the funding history on Cash."
        )
    if balance and balance.oversold:
        warnings.append("Review sales that exceeded the units held on Trades.")
    rows, total = _allocation_rows(data, plan, weights, balance, has_targets)
    for row in rows:
        if row.ticker is not None:
            row.sector = securities[row.ticker].sector
    for status in ("missing", "stale"):
        affected = [r.ticker for r in rows if r.price_status == status]
        if affected:
            warnings.append(
                f"Refresh {status} prices for {', '.join(affected)} before simulating trades."
            )
    simulation = None
    if total and has_targets and not warnings:
        cash = rows[-1]
        simulation = simulate(rows, total, cash.value, cash.target_pct)
    elif total == ZERO:
        warnings.append("Record a deposit or add funded holdings to calculate portfolio weights.")
    report = AllocationReport(
        as_of=data.today,
        currencies=choices,
        tickers=list(securities),
        plan=plan,
        saved_by=saved.recorded_by.name if saved else None,
        saved_at=saved.created_at if saved else None,
        total_value=total,
        rows=rows,
        warnings=warnings,
        simulation=simulation,
    )
    if save_as:
        db.commit()
    return report
