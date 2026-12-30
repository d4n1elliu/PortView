from dataclasses import dataclass, field
from datetime import date

from sqlalchemy.orm import Session

from app.schemas.portfolio_health import (
    ConcentrationAlert,
    CurrentDrawdown,
    DriftAlert,
    OversoldAlert,
    PortfolioHealth,
    PriceAlert,
    ShortfallAlert,
)
from app.services.allocation import (
    AllocationData,
    allocation_data,
    latest_plans,
    saved_allocation_rows,
)
from app.services.ledger_errors import InvalidEntry
from app.services.portfolio_risk import total_return_risk
from app.services.rebalancing import HUNDRED


@dataclass
class HealthAssessment:
    report: PortfolioHealth
    unavailable_allocations: set[str] = field(default_factory=set)
    awaiting_drawdown: bool = False


def _check_drawdown(db: Session, data: AllocationData, report: PortfolioHealth):
    if len({h.security.currency for h in data.holdings}) > 1:
        report.unavailable.append("Drawdown needs a single trading currency.")
        return
    if any(
        h.position.oversold_quantity or h.price_status in ("missing", "stale")
        for h in data.holdings
    ):
        report.unavailable.append("Drawdown needs current prices and a complete trade history.")
        return
    if not any(h.position.is_open for h in data.holdings):
        report.unavailable.append("Drawdown checks start with an open position.")
        return
    try:
        risk = total_return_risk(db, "inception", as_of=data.today)
    except InvalidEntry as error:
        report.unavailable.append(str(error))
        return
    if risk.unpriced:
        report.unavailable.append(
            f"Drawdown needs historical prices for {', '.join(risk.unpriced)}."
        )
        return
    if not risk.portfolio:
        report.unavailable.append("Drawdown needs at least two valuations.")
        return
    if data.last_trade_on and risk.as_of < data.last_trade_on:
        report.unavailable.append("Drawdown needs a valuation that includes the latest trade.")
        return
    report.drawdown = CurrentDrawdown(
        as_of=risk.as_of,
        peak_date=risk.portfolio.current_peak_date,
        decline_pct=-risk.portfolio.current_drawdown * HUNDRED,
    )


def portfolio_health(db: Session, *, as_of: date | None = None) -> HealthAssessment:
    data = allocation_data(db, as_of=as_of)
    report = PortfolioHealth(as_of=data.today, has_activity=bool(data.balances))
    assessment = HealthAssessment(report)
    if not report.has_activity:
        return assessment

    for h in data.holdings:
        if h.position.oversold_quantity:
            report.alerts.append(
                OversoldAlert(
                    ticker=h.security.ticker,
                    currency=h.security.currency,
                    units=h.position.oversold_quantity,
                )
            )

    latest = latest_plans(db)
    for balance in data.balances:
        currency = balance.currency
        if balance.first_shortfall_on:
            report.alerts.append(
                ShortfallAlert(currency=currency, first_shortfall_on=balance.first_shortfall_on)
            )

        plan, rows, total = saved_allocation_rows(data, balance, latest.get(currency))
        bad_prices = [r for r in rows if r.quantity and r.price_status in ("missing", "stale")]
        for row in bad_prices:
            report.alerts.append(
                PriceAlert(
                    kind="missing_price" if row.price_status == "missing" else "stale_price",
                    currency=currency,
                    ticker=row.ticker,
                    price_date=row.price_date,
                )
            )

        if bad_prices or total is None:
            assessment.unavailable_allocations.add(currency)
            report.unavailable.append(
                f"{currency} allocation needs current prices and complete cash and trade history."
            )
            continue
        if not total:
            assessment.unavailable_allocations.add(currency)
            report.unavailable.append(f"{currency} allocation needs a positive portfolio value.")
            continue
        for row in rows:
            if row.outside_limit:
                report.alerts.append(
                    DriftAlert(
                        currency=currency,
                        ticker=row.ticker,
                        drift_pp=row.drift_pp,
                        target_pct=row.target_pct,
                        limit_pp=plan.drift_limit_pp,
                    )
                )
            if row.concentrated:
                report.alerts.append(
                    ConcentrationAlert(
                        currency=currency,
                        ticker=row.ticker,
                        weight_pct=row.weight_pct,
                        limit_pct=plan.concentration_limit_pct,
                    )
                )

    _check_drawdown(db, data, report)
    assessment.awaiting_drawdown = report.drawdown is None and any(
        h.position.is_open for h in data.holdings
    )
    return assessment
