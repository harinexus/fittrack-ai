from datetime import date

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import get_current_user
from app.models.user import User
from app.schemas.tracking import (
    DailyNutritionTrackingResponse,
    DailyWaterSummaryResponse,
    NutritionRangePoint,
    WaterGoalUpdateRequest,
    WaterHistoryDay,
    WaterLogCreate,
    WaterLogResponse,
)
from app.services.tracking_service import (
    delete_water_entry,
    get_daily_nutrition_tracking,
    get_daily_water_summary,
    get_nutrition_range,
    get_water_history,
    log_water_intake,
    update_water_goal,
)

water_router = APIRouter(prefix="/water", tags=["Water Tracker"])
nutrition_router = APIRouter(prefix="/nutrition", tags=["Calorie & Nutrition Tracker"])


@water_router.post("", response_model=WaterLogResponse, status_code=status.HTTP_201_CREATED)
def add_water_log(
    payload: WaterLogCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> WaterLogResponse:
    """Log water intake in milliliters."""
    return log_water_intake(db, current_user, payload)


@water_router.delete("/{entry_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_water_log(
    entry_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> None:
    """Delete a logged water intake entry."""
    delete_water_entry(db, current_user, entry_id)


@water_router.get("/daily", response_model=DailyWaterSummaryResponse)
def read_daily_water(
    target_date: date | None = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> DailyWaterSummaryResponse:
    """Retrieve daily hydration totals and remaining water goal."""
    return get_daily_water_summary(db, current_user, target_date=target_date)


@water_router.get("/history", response_model=list[WaterHistoryDay])
def read_water_history(
    days: int = Query(default=7, ge=1, le=30),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[WaterHistoryDay]:
    """Retrieve daily hydration history over the past N days."""
    return get_water_history(db, current_user, days=days)


@water_router.put("/goal")
def set_water_goal(
    payload: WaterGoalUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, int]:
    """Update the authenticated user's daily hydration goal."""
    updated = update_water_goal(db, current_user, payload.daily_water_ml)
    return {"daily_water_ml": updated}


@nutrition_router.get("/daily", response_model=DailyNutritionTrackingResponse)
def read_daily_nutrition(
    target_date: date | None = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> DailyNutritionTrackingResponse:
    """Retrieve daily calorie target, intake, separate workout burn, macros, and water."""
    return get_daily_nutrition_tracking(db, current_user, target_date=target_date)


@nutrition_router.get("/range", response_model=list[NutritionRangePoint])
def read_nutrition_range(
    days: int = Query(default=7, ge=1, le=30),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[NutritionRangePoint]:
    """Retrieve multi-day nutrition and exercise burn trend data."""
    return get_nutrition_range(db, current_user, days=days)
