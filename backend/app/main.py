import asyncio
import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, HTTPException, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app import config
from app.config import AI_ENABLED, AI_TRACING, CORS_ORIGINS
from app.database import get_db
from app.error_reporting import error_reporting
from app.modules.cash.router import router as cash_router
from app.modules.dashboard.router import router as dashboard_router
from app.modules.health_alerts import delivery as health_alert_mail
from app.modules.health_alerts.router import router as health_alerts_router
from app.modules.income.router import router as income_router
from app.modules.notifications.router import router as notifications_router
from app.modules.passkeys.router import router as passkeys_router
from app.modules.saved_views.router import router as saved_views_router
from app.modules.security_activity.router import router as activity_router
from app.modules.security_activity.service import run_cleanup
from app.modules.watchlist import price_alert_mail
from app.modules.watchlist.router import router as watchlist_router
from app.observability import configure_logging, log_event
from app.request_log import REQUEST_ID_HEADER, RequestLogMiddleware
from app.routes import (
    ai,
    allocation,
    auth,
    corporate_actions,
    holdings,
    portfolio,
    research,
    securities,
    trades,
)
from app.routes.dependencies import get_current_user
from app.routes.errors import register_error_handlers
from app.services import mail, report_schedule

configure_logging()


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    with error_reporting():
        if AI_ENABLED:
            from app.ai.memory import create_checkpoint_tables

            try:
                create_checkpoint_tables()
            except Exception as error:  # noqa: BLE001 - AI startup must not block portfolio access.
                log_event("conversation_setup_failed", level=logging.ERROR, error=error)
            if AI_TRACING:
                log_event("langsmith_tracing_enabled")
        stop = asyncio.Event()
        workers = [
            asyncio.create_task(mail.run_sender(job, deliver, settings, stop))
            for job, deliver, settings in (
                ("price_alert", price_alert_mail.deliver_next, config.price_alert_mail()),
                ("health_alert", health_alert_mail.deliver_next, config.health_alert_mail()),
                ("portfolio_report", report_schedule.deliver_next, config.portfolio_report_mail()),
            )
            if settings is not None
        ]
        workers.append(asyncio.create_task(run_cleanup(stop)))
        try:
            yield
        finally:
            stop.set()
            await asyncio.gather(*workers)


app = FastAPI(title="PortView API", lifespan=lifespan)

SAFE_METHODS = {"GET", "HEAD", "OPTIONS"}


@app.middleware("http")
async def reject_cross_site_changes(request: Request, call_next):
    # Reject cross-site writes that could use the session cookie.
    origin = request.headers.get("origin")
    if request.method not in SAFE_METHODS and origin and origin not in CORS_ORIGINS:
        return JSONResponse(
            status_code=status.HTTP_403_FORBIDDEN,
            content={"detail": "This request came from a site that is not allowed."},
        )
    return await call_next(request)


app.add_middleware(RequestLogMiddleware)
app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["Retry-After", REQUEST_ID_HEADER],
)

register_error_handlers(app)

app.include_router(auth.router)
app.include_router(passkeys_router)
app.include_router(activity_router)
for router in (
    ai.router,
    allocation.router,
    cash_router,
    dashboard_router,
    health_alerts_router,
    corporate_actions.router,
    holdings.router,
    income_router,
    notifications_router,
    portfolio.router,
    research.router,
    saved_views_router,
    securities.router,
    trades.router,
    watchlist_router,
):
    app.include_router(router, dependencies=[Depends(get_current_user)])


@app.get("/health")
def health() -> dict[str, str]:
    """Confirm the API is running. Does not use the database."""
    return {"status": "ok"}


@app.get("/health/db")
def health_db(db: Session = Depends(get_db)) -> dict[str, str]:
    """Confirm the API can reach the database by running a trivial query."""
    try:
        db.execute(text("SELECT 1"))
    except SQLAlchemyError as error:
        log_event("database_unreachable", level=logging.WARNING, error=error)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Database is unreachable",
        ) from None
    return {"status": "ok", "database": "connected"}
