import logging
import re
from collections.abc import Callable, Iterable, Mapping
from dataclasses import dataclass, field
from datetime import date, timedelta

from sqlalchemy import delete, func, insert, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.config import BENCHMARK_TICKER, PRICE_LOOKBACK_DAYS, PRICE_REFRESH_OVERLAP_DAYS
from app.domain.pricing import DailyClose, price_status
from app.models import BenchmarkPrice, Price, Security
from app.modules.health_alerts.service import record_health_alerts
from app.modules.watchlist.alerts import record_price_alerts
from app.observability import log_event
from app.services.price_provider import PriceProvider, ProviderError
from app.services.prices import latest_price_dates, save_closes
from app.services.securities import list_securities

SaveCloses = Callable[[Security, list[DailyClose]], int]


@dataclass
class RefreshResult:
    attempted: int = 0
    saved: int = 0
    failed: list[str] = field(default_factory=list)
    stale: list[str] = field(default_factory=list)
    missing: list[str] = field(default_factory=list)
    alerts_failed: bool = False

    @property
    def needs_attention(self) -> bool:
        return bool(self.failed or self.stale or self.missing or self.alerts_failed)


def refresh_prices(db: Session, provider: PriceProvider, today: date) -> RefreshResult:
    """Refresh the prices of every security in the database."""
    latest = latest_price_dates(db, up_to=today)
    earliest = db.scalar(select(func.min(Price.price_date)))

    def save(security: Security, closes: list[DailyClose]) -> int:
        try:
            if security.ticker == BENCHMARK_TICKER:
                _replace_benchmark(db, security.id, closes)
                start, _ = refresh_window(latest.get(security.id), today)
                closes = [c for c in closes if c.price_date >= start]
            saved = save_closes(db, security.id, closes)
            db.commit()
        except Exception:
            db.rollback()
            raise
        return saved

    result = refresh_securities(
        list_securities(db), latest, provider, today, save, benchmark_start=earliest
    )
    try:
        record_price_alerts(db, today, latest)
        db.commit()
    except (SQLAlchemyError, ArithmeticError, ValueError) as error:
        db.rollback()
        result.alerts_failed = True
        log_event("price_alerts_failed", level=logging.ERROR, error=error, job="price_refresh")
    try:
        record_health_alerts(db, today)
        db.commit()
    except (SQLAlchemyError, ArithmeticError, ValueError) as error:
        db.rollback()
        result.alerts_failed = True
        log_event("health_alerts_failed", level=logging.ERROR, error=error, job="price_refresh")
    return result


def _replace_benchmark(db: Session, security_id: int, closes: list[DailyClose]) -> None:
    # Distributions can rebase the entire adjusted series. Never join different fetches.
    rows = [
        {"security_id": security_id, "price_date": c.price_date, "adjusted_close": c.adjusted_close}
        for c in closes
        if c.adjusted_close is not None
    ]
    if not rows:
        log_event("benchmark_adjustments_missing", level=logging.WARNING, job="price_refresh")
        return
    db.execute(delete(BenchmarkPrice).where(BenchmarkPrice.security_id == security_id))
    db.execute(insert(BenchmarkPrice), rows)


def refresh_securities(
    securities: Iterable[Security],
    latest_dates: Mapping[int, date],
    provider: PriceProvider,
    today: date,
    save: SaveCloses,
    *,
    benchmark_start: date | None = None,
) -> RefreshResult:
    """Check the latest available close even when a provider returns no rows."""
    result = RefreshResult()
    for security in securities:
        result.attempted += 1
        latest = latest_dates.get(security.id)
        start, end = refresh_window(latest, today)
        if security.ticker == BENCHMARK_TICKER:
            start = min(start, benchmark_start or start, refresh_window(None, today)[0])
        try:
            closes = provider.fetch_closes(security.ticker, start, end)
            if closes:
                newest = max(close.price_date for close in closes)
                if newest > today:
                    raise ProviderError(f"Received a future close for {newest}")
                result.saved += save(security, closes)
                latest = max(latest, newest) if latest else newest
        except Exception as error:  # noqa: BLE001 - One failure must not stop other securities.
            _price_issue(security.ticker, "failed", error)
            result.failed.append(security.ticker)
            continue
        status = price_status(latest, today)
        if status in {"missing", "stale"}:
            _price_issue(security.ticker, status)
        if status == "missing":
            result.missing.append(security.ticker)
        elif status == "stale":
            result.stale.append(security.ticker)
    return result


def _price_issue(ticker: str, outcome: str, error: Exception | None = None) -> None:
    log_event(
        "price_issue",
        level=logging.WARNING,
        error=error,
        job="price_refresh",
        ticker=ticker if re.fullmatch(r"[A-Z0-9]{1,12}(?:\.AX)?", ticker) else "unknown",
        outcome=outcome,
    )


def refresh_window(
    latest_stored: date | None,
    today: date,
    overlap_days: int = PRICE_REFRESH_OVERLAP_DAYS,
    lookback_days: int = PRICE_LOOKBACK_DAYS,
) -> tuple[date, date]:
    """Return the first and last day to fetch for one security."""
    days_back = (
        lookback_days if latest_stored is None else (today - latest_stored).days + overlap_days
    )
    return today - timedelta(days=days_back), today
