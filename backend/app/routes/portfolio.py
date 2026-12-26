from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import User
from app.models.security import DEFAULT_CURRENCY
from app.routes.dependencies import PageParams, get_current_user, page_params, require_permission
from app.schemas.contributions import ContributionReport
from app.schemas.portfolio_health import PortfolioHealth
from app.schemas.portfolio_history import PortfolioHistoryPoint
from app.schemas.portfolio_performance import PerformanceRead, TotalReturnRead
from app.schemas.portfolio_risk import ReturnBasis, RiskPeriod, RiskReport
from app.schemas.portfolio_value import PortfolioValueHistory
from app.schemas.report import (
    DeliveryHistory,
    ReportFrequency,
    ReportPreference,
    ReportPreview,
    ReportSettings,
)
from app.schemas.statement import Statement, StatementPreview
from app.services import portfolio_history as portfolio_history_service
from app.services import portfolio_performance as portfolio_performance_service
from app.services.contributions import list_contributions
from app.services.permissions import Permission
from app.services.portfolio_health import portfolio_health
from app.services.portfolio_report import preview_report
from app.services.portfolio_risk import list_risk
from app.services.portfolio_value import portfolio_value_history
from app.services.report_schedule import delivery_history, report_settings, set_preference
from app.services.statement import build_statement
from app.services.statement_export import positions_csv, version_of
from app.services.total_return import list_total_return

router = APIRouter(prefix="/portfolio", tags=["portfolio"])


@router.get("/reports/preview", response_model=ReportPreview)
def read_report_preview(
    response: Response,
    frequency: ReportFrequency = "weekly",
    on: date | None = None,
    db: Session = Depends(get_db),
):
    response.headers["Cache-Control"] = "no-store"
    return preview_report(db, frequency, on)


@router.get("/reports/history", response_model=DeliveryHistory)
def read_report_history(
    response: Response,
    page: PageParams = Depends(page_params),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    response.headers["Cache-Control"] = "no-store"
    return delivery_history(db, user.id, page.limit, page.offset)


@router.get("/reports", response_model=ReportSettings)
def read_report_settings(
    response: Response, user: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    response.headers["Cache-Control"] = "no-store"
    return report_settings(db, user)


@router.put("/reports", response_model=ReportSettings)
def update_report_settings(
    data: ReportPreference,
    response: Response,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    response.headers["Cache-Control"] = "no-store"
    settings = set_preference(db, user.id, data)
    if settings is None:
        raise HTTPException(
            status.HTTP_403_FORBIDDEN, "Portfolio emails are unavailable for this account."
        )
    return settings


@router.get("/health", response_model=PortfolioHealth)
def read_portfolio_health(response: Response, db: Session = Depends(get_db)):
    response.headers["Cache-Control"] = "no-store"
    return portfolio_health(db)


@router.get("/history", response_model=list[PortfolioHistoryPoint])
def list_portfolio_history(db: Session = Depends(get_db)):
    """List the market value and cost basis of the portfolio on each priced date, oldest first."""
    points = portfolio_history_service.list_portfolio_history(db)
    return [PortfolioHistoryPoint.from_point(point) for point in points]


@router.get("/value-history", response_model=PortfolioValueHistory)
def read_portfolio_value_history(
    response: Response,
    currency: str = Query(DEFAULT_CURRENCY, pattern="^[A-Z]{3}$"),
    period: RiskPeriod = "inception",
    db: Session = Depends(get_db),
):
    response.headers["Cache-Control"] = "no-store"
    return portfolio_value_history(db, currency, period)


@router.get("/performance", response_model=TotalReturnRead | PerformanceRead)
def read_portfolio_performance(basis: ReturnBasis = "price", db: Session = Depends(get_db)):
    """Time-weighted price returns or total returns including recorded net cash income."""
    if basis == "total":
        return TotalReturnRead.from_total(list_total_return(db))
    return PerformanceRead.from_performance(portfolio_performance_service.list_performance(db))


@router.get("/contributions", response_model=ContributionReport)
def read_contributions(
    basis: ReturnBasis = "price", period: RiskPeriod = "inception", db: Session = Depends(get_db)
):
    return list_contributions(db, basis, period)


@router.get("/risk", response_model=RiskReport)
def read_portfolio_risk(
    basis: ReturnBasis = "price", period: RiskPeriod = "inception", db: Session = Depends(get_db)
):
    """Measure risk on the selected time-weighted return series."""
    return list_risk(db, basis, period)


def _statement(
    currency: str = Query(DEFAULT_CURRENCY, pattern="^[A-Z]{3}$"),
    date_from: date | None = None,
    date_to: date | None = None,
    db: Session = Depends(get_db),
) -> Statement:
    return build_statement(db, currency, date_from, date_to)


@router.get("/statement", response_model=StatementPreview)
def read_statement(response: Response, statement: Statement = Depends(_statement)):
    response.headers["Cache-Control"] = "no-store"
    return StatementPreview(**statement.model_dump(), version=version_of(statement))


@router.get(
    "/statement/positions.csv",
    response_class=Response,
    responses={200: {"content": {"text/csv": {"schema": {"type": "string"}}}}},
    dependencies=[Depends(require_permission(Permission.EXPORT_STATEMENTS))],
)
def export_positions(
    version: str = Query(pattern="^[a-f0-9]{64}$"), statement: Statement = Depends(_statement)
):
    name = f"portview-positions-{statement.currency}-{statement.date_from}-{statement.date_to}.csv"
    return Response(
        positions_csv(statement, version),
        media_type="text/csv",
        headers={
            "Content-Disposition": f'attachment; filename="{name}"',
            "Cache-Control": "no-store",
        },
    )
