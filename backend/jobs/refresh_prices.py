"""Run python -m jobs.refresh_prices to fetch and upsert the latest closing prices."""

import logging
import sys
from time import perf_counter

from app.error_reporting import error_reporting
from app.observability import configure_logging, log_event


def _refresh():
    from app.database import SessionLocal
    from app.services.market_time import market_today
    from app.services.price_refresh import refresh_prices
    from jobs.yahoo_provider import YahooPriceProvider

    with SessionLocal() as db:
        return refresh_prices(db, YahooPriceProvider(), market_today())


def main() -> int:
    configure_logging()
    with error_reporting():
        return _run()


def _run() -> int:
    started = perf_counter()
    try:
        result = _refresh()
    except Exception as error:  # noqa: BLE001 - Return a failing exit code without printing credentials.
        log_event("price_refresh_failed", level=logging.ERROR, job="price_refresh", error=error)
        return 1

    log_event(
        "price_refresh_completed",
        level=logging.ERROR if result.needs_attention else logging.INFO,
        job="price_refresh",
        outcome="incomplete" if result.needs_attention else "success",
        duration_ms=round((perf_counter() - started) * 1000, 2),
        attempted=result.attempted,
        saved=result.saved,
        failed=len(result.failed),
        stale=len(result.stale),
        missing=len(result.missing),
        alerts_failed=result.alerts_failed,
    )
    return 1 if result.needs_attention else 0


if __name__ == "__main__":
    sys.exit(main())
