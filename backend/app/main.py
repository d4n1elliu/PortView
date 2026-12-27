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
from app.modules.cash.router import router as cash_router
from app.modules.income.router import router as income_router
from app.modules.watchlist import price_alert_mail
from app.modules.watchlist.router import router as watchlist_router
from app.request_log import LOG_FORMAT, log_request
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

logging.basicConfig(level=logging.INFO, format=LOG_FORMAT)
logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    if AI_ENABLED:
        from app.ai.memory import create_checkpoint_tables

        try:
            create_checkpoint_tables()
        except Exception:
            logger.exception("Could not prepare the tables that hold conversations")
        if AI_TRACING:
            logger.info("Tracing is on: each answer's model and tool calls are sent to LangSmith")
    stop = asyncio.Event()
    senders = [
        asyncio.create_task(mail.run_sender(deliver, settings, stop))
        for deliver, settings in (
            (price_alert_mail.deliver_next, config.price_alert_mail()),
            (report_schedule.deliver_next, config.portfolio_report_mail()),
        )
        if settings is not None
    ]
    try:
        yield
    finally:
        stop.set()
        await asyncio.gather(*senders)


app = FastAPI(title="PortView API", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    # Lets the page read how long a locked-out visitor must wait.
    expose_headers=["Retry-After"],
)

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


app.middleware("http")(log_request)

register_error_handlers(app)

app.include_router(auth.router)
for router in (
    ai.router,
    allocation.router,
    cash_router,
    corporate_actions.router,
    holdings.router,
    income_router,
    portfolio.router,
    research.router,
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
        # Database errors can contain the host name.
        logger.error("Database health check failed: %s", type(error).__name__)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Database is unreachable",
        ) from None
    return {"status": "ok", "database": "connected"}
