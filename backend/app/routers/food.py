from datetime import date

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import get_current_user
from app.models.user import User
from app.schemas.food import (
    DailyFoodDiaryResponse,
    FoodItemCreate,
    FoodItemResponse,
    FoodLogCreate,
    FoodLogResponse,
    FoodLogUpdate,
)
from app.services.food_service import (
    create_custom_food_item,
    create_food_log,
    delete_food_log,
    get_daily_food_diary,
    search_food_items,
    update_food_log,
)

foods_router = APIRouter(prefix="/foods", tags=["Food Catalog"])
food_logs_router = APIRouter(prefix="/food-logs", tags=["Food Diary"])


@foods_router.get("", response_model=list[FoodItemResponse])
def search_foods(
    q: str = Query(default="", max_length=100),
    category: str | None = Query(default=None),
    dietary_preference: str | None = Query(default=None),
    respect_profile_constraints: bool = Query(default=False),
    limit: int = Query(default=60, ge=1, le=200),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[FoodItemResponse]:
    """Search Indian/South Indian and general food items with optional dietary filters."""
    allergens = (
        current_user.profile.allergies
        if (respect_profile_constraints and current_user.profile)
        else None
    )
    pref = dietary_preference or (
        current_user.profile.dietary_preference
        if (respect_profile_constraints and current_user.profile)
        else None
    )
    return search_food_items(
        db,
        current_user,
        q=q,
        category=category,
        dietary_preference=pref,
        exclude_allergens=allergens,
        limit=limit,
    )


@foods_router.post("", response_model=FoodItemResponse, status_code=status.HTTP_201_CREATED)
def add_custom_food(
    payload: FoodItemCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> FoodItemResponse:
    """Create a custom food item scoped to the authenticated user."""
    return create_custom_food_item(db, current_user, payload)


@food_logs_router.get("", response_model=DailyFoodDiaryResponse)
def read_food_diary(
    log_date: date | None = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> DailyFoodDiaryResponse:
    """Retrieve food diary entries and daily nutritional totals for a date."""
    return get_daily_food_diary(db, current_user, target_date=log_date)


@food_logs_router.post("", response_model=FoodLogResponse, status_code=status.HTTP_201_CREATED)
def add_food_log(
    payload: FoodLogCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> FoodLogResponse:
    """Log a meal entry manually or from the nutrition database."""
    return create_food_log(db, current_user, payload)


@food_logs_router.put("/{log_id}", response_model=FoodLogResponse)
def edit_food_log(
    log_id: int,
    payload: FoodLogUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> FoodLogResponse:
    """Edit an existing food diary entry."""
    return update_food_log(db, current_user, log_id, payload)


@food_logs_router.delete("/{log_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_food_log(
    log_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> None:
    """Delete a food diary entry."""
    delete_food_log(db, current_user, log_id)
