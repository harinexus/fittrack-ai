from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import get_current_user
from app.models.user import User
from app.schemas.auth import UserGoalResponse, UserProfileResponse
from app.schemas.profile import (
    GoalCalculateRequest,
    ProfileBundleResponse,
    SuggestedTargetsResponse,
    UserGoalUpdate,
    UserProfileUpdate,
    WeightLogCreate,
    WeightLogResponse,
)
from app.services.auth_service import get_active_goal
from app.services.profile_service import (
    add_weight_log,
    get_profile_bundle,
    list_weight_logs,
    preview_or_apply_recommended_goal,
    set_active_goal,
    update_profile,
)

router = APIRouter(prefix="/profile", tags=["Profile & Goals"])


@router.get("", response_model=ProfileBundleResponse)
def get_my_profile(current_user: User = Depends(get_current_user)) -> ProfileBundleResponse:
    """Retrieve the authenticated user's profile and active goal."""
    return get_profile_bundle(current_user)


@router.put("", response_model=UserProfileResponse)
def update_my_profile(
    payload: UserProfileUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UserProfileResponse:
    """Update the authenticated user's profile fields."""
    profile = update_profile(db, current_user, payload)
    return UserProfileResponse.model_validate(profile)


@router.get("/goals", response_model=UserGoalResponse | None)
def get_my_active_goal(current_user: User = Depends(get_current_user)) -> UserGoalResponse | None:
    """Return the user's active nutrition and workout goal."""
    goal = get_active_goal(current_user)
    return UserGoalResponse.model_validate(goal) if goal else None


@router.put("/goals", response_model=UserGoalResponse)
def update_my_goal(
    payload: UserGoalUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UserGoalResponse:
    """Save custom daily calorie, macro, and water goals within safe bounds."""
    goal = set_active_goal(db, current_user, payload)
    return UserGoalResponse.model_validate(goal)


@router.post("/goals/calculate", response_model=SuggestedTargetsResponse)
def calculate_goal_targets(
    payload: GoalCalculateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> SuggestedTargetsResponse:
    """Compute recommended targets from profile metrics and optionally apply them."""
    return preview_or_apply_recommended_goal(db, current_user, payload)


@router.get("/weight-logs", response_model=list[WeightLogResponse])
def get_weight_logs(
    limit: int = Query(default=30, ge=1, le=180),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[WeightLogResponse]:
    """List recorded weight history entries."""
    logs = list_weight_logs(db, current_user, limit=limit)
    return [WeightLogResponse.model_validate(item) for item in logs]


@router.post("/weight-logs", response_model=WeightLogResponse, status_code=status.HTTP_201_CREATED)
def create_weight_log(
    payload: WeightLogCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> WeightLogResponse:
    """Record a body weight entry and update profile weight."""
    entry = add_weight_log(db, current_user, payload)
    return WeightLogResponse.model_validate(entry)
