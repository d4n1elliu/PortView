from datetime import date
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.models import AllocationPlan, LedgerEvent, Security, User
from app.schemas.allocation import AllocationReport, AllocationRow, PlanInput, Target
from app.schemas.common import CENTS, round_decimal
from app.services.cash import cash_history, currencies
from app.services.holdings import build_holdings
from app.services.ledger_errors import InvalidEntry, LedgerConflict
from app.services.market_time import market_today
from app.services.positions import ZERO
from app.services.price_quality import price_status
from app.services.prices import latest_prices
from app.services.rebalancing import HUNDRED, percent, simulate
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


def _security_rows(
    db: Session, currency: str, today: date, weights: dict[str, Decimal], has_targets: bool
) -> list[AllocationRow]:
    prices = latest_prices(db, today)
    splits = active_splits(db)
    actions = by_ticker(splits)
    positions = build_holdings(
        list_trades_oldest_first(db, up_to=today), False, prices, as_of=today, splits=splits
    )
    held = {
        h.security.ticker: h.position.quantity
        for h in positions
        if h.security.currency == currency and h.position.is_open
    }
    rows = []
    for ticker in sorted(held.keys() | weights.keys()):
        price = prices.get(ticker)
        quantity = held.get(ticker, ZERO)
        day = price.price_date if price else None
        status = price_status(day, today)
        close = price_in_units(price, today, actions.get(ticker, ())) if price else None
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


def allocation(
    db: Session, currency: str, draft: PlanInput | None = None, save_as: User | None = None
) -> AllocationReport:
    choices = currencies(db)
    if currency not in choices:
        raise InvalidEntry("Choose a portfolio currency.")
    tickers = list(
        db.scalars(
            select(Security.ticker).where(Security.currency == currency).order_by(Security.ticker)
        )
    )
    saved = _current(db, currency)
    if draft and draft.revision != (saved.revision if saved else 0):
        raise LedgerConflict(CONFLICT)
    plan = draft or _settings(currency, saved)
    weights = _weights(plan, set(tickers))
    if save_as:
        saved = _save(db, plan, weights, saved, save_as)
        plan = _settings(currency, saved)
    has_targets = draft is not None or saved is not None
    today = market_today()
    _, balances = cash_history(db, today)
    balance = next((b for b in balances if b.currency == currency), None)
    warnings = []
    cash = balance.balance if balance else Decimal("0.00")
    if balance and balance.first_shortfall_on:
        warnings.append(
            f"Cash fell below zero on {balance.first_shortfall_on}. Check the funding history on Cash."
        )
        cash = None
    if balance and balance.oversold:
        warnings.append("Review sales that exceeded the units held on Trades.")
        cash = None
    rows = _security_rows(db, currency, today, weights, has_targets)
    for status in ("missing", "stale"):
        affected = [r.ticker for r in rows if r.price_status == status]
        if affected:
            warnings.append(
                f"Refresh {status} prices for {', '.join(affected)} before simulating trades."
            )
    cash_pct = HUNDRED - sum(weights.values(), ZERO)
    rows.append(
        AllocationRow(ticker=None, value=cash, target_pct=cash_pct if has_targets else None)
    )
    total = None if any(r.value is None for r in rows) else sum((r.value for r in rows), ZERO)
    simulation = None
    if total:
        for row in rows:
            row.weight_pct = percent(row.value, total)
            row.concentrated = (
                row.ticker is not None and row.weight_pct > plan.concentration_limit_pct
            )
            if row.target_pct is not None:
                row.drift_pp = row.weight_pct - row.target_pct
                row.outside_limit = abs(row.drift_pp) >= plan.drift_limit_pp
        if has_targets and not warnings:
            simulation = simulate(rows, total, cash, cash_pct)
    elif total == ZERO:
        warnings.append("Record a deposit or add funded holdings to calculate portfolio weights.")
    report = AllocationReport(
        as_of=today,
        currencies=choices,
        tickers=tickers,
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
