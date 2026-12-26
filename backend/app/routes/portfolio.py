from datetime import date

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.security import DEFAULT_CURRENCY
from app.routes.dependencies import require_permission
from app.schemas.contributions import ContributionReport
from app.schemas.portfolio_health import PortfolioHealth
from app.schemas.portfolio_history import PortfolioHistoryPoint
from app.schemas.portfolio_performance import PerformanceRead, TotalReturnRead
from app.schemas.portfolio_risk import ReturnBasis, RiskPeriod, RiskReport
from app.schemas.statement import Statement, StatementPreview
from app.services import portfolio_history as portfolio_history_service
from app.services import portfolio_performance as portfolio_performance_service
from app.services.contributions import list_contributions
from app.services.permissions import Permission
from app.services.portfolio_health import portfolio_health
from app.services.portfolio_risk import list_risk
from app.services.statement import build_statement
from app.services.statement_export import positions_csv, version_of
from app.services.total_return import list_total_return

router = APIRouter(prefix="/portfolio", tags=["portfolio"])


@router.get("/health", response_model=PortfolioHealth)
def read_portfolio_health(response: Response, db: Session = Depends(get_db)):
    response.headers["Cache-Control"] = "no-store"
    return portfolio_health(db)


@router.get("/history", response_model=list[PortfolioHistoryPoint])
def list_portfolio_history(db: Session = Depends(get_db)):
    """List the market value and cost basis of the portfolio on each priced date, oldest first."""
    points = portfolio_history_service.list_portfolio_history(db)
    return [PortfolioHistoryPoint.from_point(point) for point in points]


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
    responses={200: {"content": {"text/csv": {}}}},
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
