import logging
from collections.abc import Callable, Iterable, Mapping
from dataclasses import dataclass, field
from datetime import date, timedelta
from functools import partial

from sqlalchemy.orm import Session

from app.config import PRICE_LOOKBACK_DAYS, PRICE_REFRESH_OVERLAP_DAYS
from app.models import Security
from app.services.price_provider import DailyClose, PriceProvider, ProviderError
from app.services.price_quality import price_status
from app.services.prices import latest_price_dates, save_closes
from app.services.securities import list_securities

logger = logging.getLogger(__name__)

SaveCloses = Callable[[Security, list[DailyClose]], int]


@dataclass
class RefreshResult:
    attempted: int = 0
    saved: int = 0
    failed: list[str] = field(default_factory=list)
    stale: list[str] = field(default_factory=list)
    missing: list[str] = field(default_factory=list)

    @property
    def needs_attention(self) -> bool:
        return bool(self.failed or self.stale or self.missing)


def refresh_prices(db: Session, provider: PriceProvider, today: date) -> RefreshResult:
    """Refresh the prices of every security in the database."""
    return refresh_securities(
        list_securities(db),
        latest_price_dates(db, up_to=today),
        provider,
        today,
        partial(_save_and_commit, db),
    )


def _save_and_commit(db: Session, security: Security, closes: list[DailyClose]) -> int:
    """Save one security's closes in their own transaction."""
    try:
        saved = save_closes(db, security.id, closes)
        db.commit()
    except Exception:
        db.rollback()
        raise
    return saved


def refresh_securities(
    securities: Iterable[Security],
    latest_dates: Mapping[int, date],
    provider: PriceProvider,
    today: date,
    save: SaveCloses,
) -> RefreshResult:
    """Check the latest available close even when a provider returns no rows."""
    result = RefreshResult()
    for security in securities:
        result.attempted += 1
        latest = latest_dates.get(security.id)
        start, end = refresh_window(latest, today)
        try:
            closes = provider.fetch_closes(security.ticker, start, end)
            if closes:
                newest = max(close.price_date for close in closes)
                if newest > today:
                    raise ProviderError(f"Received a future close for {newest}")
                result.saved += save(security, closes)
                latest = max(latest, newest) if latest else newest
        except Exception:
            logger.exception("Could not refresh prices for %s", security.ticker)
            result.failed.append(security.ticker)
            continue
        status = price_status(latest, today)
        if status == "missing":
            result.missing.append(security.ticker)
        elif status == "stale":
            result.stale.append(security.ticker)
    return result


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
