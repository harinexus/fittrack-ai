from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import get_current_user
from app.models.user import User
from app.schemas.diet import (
    DietMealReplaceRequest,
    DietPlanGenerateRequest,
    DietPlanResponse,
)
from app.services.diet_service import (
    generate_diet_plan,
    get_diet_plan,
    list_diet_plans,
    replace_diet_meal,
    save_diet_plan,
)

router = APIRouter(prefix="/diet-plans", tags=["AI Diet Planner"])


@router.post("/generate", response_model=DietPlanResponse, status_code=status.HTTP_201_CREATED)
def create_diet_plan(
    payload: DietPlanGenerateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> DietPlanResponse:
    """Generate a personalized meal plan validated against allergies and DB nutrition."""
    return generate_diet_plan(db, current_user, payload)


@router.get("", response_model=list[DietPlanResponse])
def get_my_diet_plans(
    limit: int = Query(default=15, ge=1, le=50),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[DietPlanResponse]:
    """List previously generated and saved diet plans."""
    return list_diet_plans(db, current_user, limit=limit)


@router.get("/{plan_id}", response_model=DietPlanResponse)
def get_single_diet_plan(
    plan_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> DietPlanResponse:
    """Retrieve a single diet plan."""
    return get_diet_plan(db, current_user, plan_id)


@router.post("/{plan_id}/save", response_model=DietPlanResponse)
def mark_plan_saved(
    plan_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> DietPlanResponse:
    """Mark a diet plan as saved for future reference."""
    return save_diet_plan(db, current_user, plan_id)


@router.post("/{plan_id}/replace-meal/{meal_id}", response_model=DietPlanResponse)
def swap_plan_meal(
    plan_id: int,
    meal_id: int,
    payload: DietMealReplaceRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> DietPlanResponse:
    """Replace one meal slot item with a validated safe alternative."""
    return replace_diet_meal(db, current_user, plan_id, meal_id, payload)
