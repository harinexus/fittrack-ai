from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import get_current_user
from app.models.user import User
from app.schemas.reports import (
    CorrelationAnalysisResponse,
    ReportsOverviewResponse,
    WeeklyReportResponse,
)
from app.services.analytics_service import (
    compute_correlation_analysis,
    generate_weekly_report,
    get_reports_overview,
    list_weekly_reports,
)

router = APIRouter(prefix="/reports", tags=["Progress Reports & Correlation"])


@router.get("/overview", response_model=ReportsOverviewResponse)
def read_reports_overview(
    days: int = Query(default=14, ge=7, le=60),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ReportsOverviewResponse:
    """Return multi-day workout, nutrition, hydration, and correlation data."""
    return get_reports_overview(db, current_user, window_days=days)


@router.get("/correlation", response_model=CorrelationAnalysisResponse)
def read_correlation_analysis(
    days: int = Query(default=30, ge=7, le=90),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> CorrelationAnalysisResponse:
    """Compute workout and nutrition consistency and non-causal correlations."""
    return compute_correlation_analysis(db, current_user, window_days=days)


@router.post("/weekly/generate", response_model=WeeklyReportResponse)
def create_or_refresh_weekly_report(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> WeeklyReportResponse:
    """Generate and persist this week's progress summary snapshot."""
    return generate_weekly_report(db, current_user)


@router.get("/weekly", response_model=list[WeeklyReportResponse])
def read_weekly_reports(
    limit: int = Query(default=12, ge=1, le=52),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[WeeklyReportResponse]:
    """List saved weekly progress reports newest first."""
    return list_weekly_reports(db, current_user, limit=limit)
