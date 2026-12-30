from calendar import monthrange
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta
from decimal import Decimal
from html import escape
from zoneinfo import ZoneInfo

from sqlalchemy.orm import Session

from app.config import BENCHMARK_TICKER, MARKET_TIMEZONE
from app.domain.pricing import price_status
from app.models import AllocationPlan
from app.modules.cash.schemas import CashBalance
from app.schemas.report import ReportFrequency, ReportPreview, ReportSection
from app.schemas.statement import Statement
from app.services.allocation import (
    AllocationData,
    allocation_data,
    latest_plans,
    saved_allocation_rows,
)
from app.services.ledger_errors import InvalidEntry
from app.services.market_time import market_today
from app.services.money_weighted import FUNDING, money_weighted_return
from app.services.portfolio_history import daily_valuations
from app.services.portfolio_performance import build_growth, return_since
from app.services.portfolio_risk import measure_risk, sparse_history
from app.services.prices import list_prices_of_traded_securities
from app.services.splits import active_splits
from app.services.statement import statement_with_transfers
from app.services.total_return import adjusted_closes, match_income
from app.services.trades import list_trades_oldest_first


@dataclass(frozen=True)
class ReportEmail:
    subject: str
    text: str
    html: str


def _money(value: Decimal | None) -> str:
    return f"{value:,.2f}" if value is not None else "unavailable"


def _performance(db: Session, statement: Statement) -> list[str]:
    currency, end = statement.currency, statement.date_to
    trades = [t for t in list_trades_oldest_first(db, up_to=end) if t.security.currency == currency]
    security_ids = {t.security_id for t in trades}
    prices = list_prices_of_traded_securities(db, up_to=end, security_ids=security_ids)
    days = list(daily_valuations(trades, prices, active_splits(db, security_ids)))
    opening = statement.opening.as_of
    baseline = next((i for i in reversed(range(len(days))) if days[i].point.as_of <= opening), None)
    if baseline is None or baseline == len(days) - 1:
        return ["Return and risk need an opening valuation and a close in this period."]
    window = days[baseline:]
    first, last = window[0].point.as_of, window[-1].point.as_of
    if (
        price_status(first, opening) != "current"
        or price_status(last, end) != "current"
        or any(day.point.unpriced for day in window)
        or trades[-1].trade_date > last
    ):
        return ["Return and risk need current valuations covering all holdings and trades."]

    points = [day.point for day in days]
    income = match_income(db, end, prices, points, currency=currency).totals
    if sum(amount for day, amount in income.items() if day > opening) != statement.income:
        return ["Return and risk are unavailable until valuations cover the period’s income."]
    dates = [day.point.as_of for day in window]
    adjusted = adjusted_closes(db, currency, end)
    if not all(day in adjusted for day in dates):
        adjusted = {}
    growth = build_growth(points, adjusted, income=income)[baseline:]
    change, _, benchmark = return_since(growth, opening)
    if change is None or not any(p.capital for p in growth[1:]):
        return ["Return and risk need invested capital during the period."]
    comparison = f"{benchmark:+.2%}" if benchmark is not None else "unavailable"
    lines = [
        f"Time-weighted total return {change:+.2%} · {BENCHMARK_TICKER} {comparison}",
        f"Valuations from {first:%d %b %Y} to {last:%d %b %Y}, excluding idle cash.",
    ]
    try:
        risk, _ = measure_risk(
            dates,
            [p.growth for p in growth],
            opening=growth[0].growth,
            sparse=sparse_history(dates),
        )
    except InvalidEntry:
        return [*lines, "Risk is unavailable for this return series."]
    lines.append(
        f"Maximum drawdown {risk.max_drawdown:.2%} · Closing drawdown {risk.current_drawdown:.2%}"
    )
    if risk.annualised_volatility is not None:
        lines.append(f"Annualised volatility {risk.annualised_volatility:.2%}")
    else:
        lines.append("Annualised volatility needs more frequent valuations.")
    carried = sorted({ticker for day in window for ticker in day.point.carried_forward})
    if carried:
        lines.append(f"Some daily valuations use earlier closes for {', '.join(carried)}.")
    return lines


def _allocation(
    data: AllocationData, balance: CashBalance, saved: AllocationPlan | None
) -> list[str]:
    plan, rows, total = saved_allocation_rows(data, balance, saved)
    if not total or any(r.quantity and r.price_status != "current" for r in rows):
        return ["Allocation checks need current prices and a complete, positive balance."]
    warnings = []
    for row in rows:
        if row.concentrated:
            warnings.append(
                f"{row.ticker} is {row.weight_pct:.2f}% of the portfolio, above the {plan.concentration_limit_pct:.2f}% limit."
            )
        if row.outside_limit:
            warnings.append(
                f"{row.ticker or 'Cash'} is {row.drift_pp:+.2f} percentage points from its {row.target_pct:.2f}% target."
            )
    if len(warnings) > 5:
        return [*warnings[:5], f"{len(warnings) - 5} more allocation warnings."]
    return warnings or ["No allocation limits breached."]


def _investor_return(statement: Statement, transfers: list[tuple[date, Decimal]]) -> str:
    opening, closing = statement.opening, statement.closing
    if opening.total is None or closing.total is None:
        return f"Money-weighted return unavailable. {FUNDING}"
    rate = money_weighted_return(
        [(opening.as_of, -opening.total), *transfers, (closing.as_of, closing.total)]
    )
    if rate.reason:
        return f"Money-weighted return unavailable. {rate.reason}"
    return f"Money-weighted return {rate.period_return:+.2%} including cash"


def _summary(
    db: Session,
    statement: Statement,
    balance: CashBalance,
    allocation: list[str],
    transfers: list[tuple[date, Decimal]],
) -> ReportSection:
    section = ReportSection(
        currency=statement.currency,
        opening=statement.opening.total,
        closing=statement.closing.total,
        holdings=statement.closing.holdings,
        cash=statement.closing.cash,
        deposits=statement.deposits,
        withdrawals=statement.withdrawals,
        income=statement.income,
        pnl=None,
        warnings=[],
        highlights=[],
        performance=[],
        allocation=allocation,
    )
    if balance.first_shortfall_on:
        section.warnings.append(
            f"Cash shortfall recorded on {balance.first_shortfall_on:%d %b %Y}. Check funding history."
        )
    if balance.oversold:
        section.warnings.append("Sales exceed recorded holdings. Check trade history.")
    bad_prices = [
        row.ticker
        for row in statement.positions
        if any(mark.price_status in ("stale", "missing") for mark in (row.opening, row.closing))
    ]
    if bad_prices:
        section.warnings.append(
            f"Stale or missing prices for {', '.join(bad_prices)}. Values may be incomplete or out of date."
        )
    if bad_prices or balance.oversold or statement.pnl is None:
        section.warnings.append("Period P&L, rankings, return and risk are unavailable.")
        return section
    section.pnl = statement.pnl
    section.performance.append(_investor_return(statement, transfers))
    positions = sorted(statement.positions, key=lambda r: r.pnl)
    if not positions:
        section.highlights.append("No investment positions during this period.")
        return section
    worst, best = positions[0], positions[-1]
    if len(positions) == 1:
        section.highlights.append(f"{best.ticker} P&L {_money(best.pnl)}")
    elif best.pnl == worst.pnl:
        section.highlights.append(f"All positions contributed {_money(best.pnl)} each.")
    else:
        section.highlights.append(
            f"Best by P&L {best.ticker} {_money(best.pnl)} · Worst by P&L {worst.ticker} {_money(worst.pnl)}"
        )
    section.performance.extend(_performance(db, statement))
    return section


def _sections(db: Session, start: date, end: date) -> list[ReportSection]:
    data = allocation_data(db, as_of=end)
    if not data.balances:
        return []
    cutoff = datetime.combine(end + timedelta(days=1), time.min, ZoneInfo(MARKET_TIMEZONE))
    plans = latest_plans(db, before=cutoff)
    sections = []
    for balance in data.balances:
        currency = balance.currency
        statement, transfers = statement_with_transfers(db, currency, start, end)
        allocation = _allocation(data, balance, plans.get(currency))
        sections.append(_summary(db, statement, balance, allocation, transfers))
    return sections


def period_start(frequency: str, day: date) -> date:
    return day - timedelta(days=day.weekday()) if frequency == "weekly" else day.replace(day=1)


def preview_report(db: Session, frequency: ReportFrequency, on: date | None) -> ReportPreview:
    latest = period_start(frequency, market_today()) - timedelta(days=1)
    day = on or latest
    if day > latest:
        raise InvalidEntry("Choose a date in a completed week or month.")
    start = period_start(frequency, day)
    end = (
        start + timedelta(days=6)
        if frequency == "weekly"
        else day.replace(day=monthrange(day.year, day.month)[1])
    )
    return ReportPreview(
        frequency=frequency,
        date_from=start,
        date_to=end,
        latest_end=latest,
        sections=_sections(db, start, end),
    )


def _email_lines(section: ReportSection) -> list[str]:
    lines = [
        f"Opening value {_money(section.opening)} · Closing value {_money(section.closing)}",
        f"Holdings {_money(section.holdings)} · Cash {_money(section.cash)}",
    ]
    if section.deposits or section.withdrawals:
        lines.append(
            f"Deposits {_money(section.deposits)} · Withdrawals {_money(section.withdrawals)}"
        )
    lines.append(f"Net dividends and distributions {_money(section.income)}")
    lines.extend(section.warnings)
    if section.pnl is not None:
        lines.append(f"Period P&L {_money(section.pnl)} including income")
    return [*lines, *section.highlights, *section.performance, *section.allocation]


def build_report(
    db: Session, start: date, end: date, frequency: str, origin: str
) -> ReportEmail | None:
    sections = [(s.currency, _email_lines(s)) for s in _sections(db, start, end)]
    if not sections:
        return None
    title = f"{frequency.capitalize()} portfolio report"
    period = f"{start:%d %b %Y} – {end:%d %b %Y}"
    subject = f"PortView · {title} · {period}"

    dashboard, account = f"{origin}/dashboard", f"{origin}/account"
    preview = f"{origin}/reports?frequency={frequency}&on={end}"
    text = "\n\n".join(
        [
            subject,
            *("\n".join([currency, *lines]) for currency, lines in sections),
            f"View this period with current data\n{preview}",
            f"View dashboard\n{dashboard}",
            f"Manage report emails\n{account}",
        ]
    )
    content = "".join(
        f'<h2 style="font-size:18px;margin:24px 0 8px">{escape(currency)}</h2>'
        + "".join(f'<p style="margin:6px 0">{escape(line)}</p>' for line in lines)
        for currency, lines in sections
    )
    html = f"""<div style="max-width:560px;margin:auto;font:16px/1.5 Arial,sans-serif;color:#0f172a">
      <div style="padding:16px 24px;background:#0f172a;color:#fff;font-size:20px"><b>PortView</b></div>
      <div style="padding:24px;border:1px solid #e2e8f0">
        <h1 style="font-size:22px;margin:0">{escape(title)}</h1>
        <p style="margin:0;color:#475569">{period}</p>
        {content}
        <a href="{escape(preview)}" style="display:inline-block;margin-top:16px;background:#0f172a;color:#fff;padding:10px 16px;border-radius:6px;text-decoration:none">View this period with current data</a>
        <p style="font-size:13px"><a href="{escape(dashboard)}">View dashboard</a> · <a href="{escape(account)}">Manage report emails</a></p>
      </div>
    </div>"""
    return ReportEmail(subject, text, html)
