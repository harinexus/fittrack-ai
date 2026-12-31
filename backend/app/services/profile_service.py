from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.models.user import User, UserGoal, UserProfile, WeightLog
from app.schemas.auth import UserGoalResponse, UserProfileResponse
from app.schemas.profile import (
    GoalCalculateRequest,
    ProfileBundleResponse,
    SuggestedTargetsResponse,
    UserGoalUpdate,
    UserProfileUpdate,
    WeightLogCreate,
)
from app.services.auth_service import get_active_goal
from app.services.nutrition_math import calculate_recommended_targets


def _require_profile(user: User) -> UserProfile:
    if user.profile is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User profile does not exist.",
        )
    return user.profile


def get_profile_bundle(user: User) -> ProfileBundleResponse:
    """Return the user's profile and active fitness goal."""
    profile = _require_profile(user)
    active_goal = get_active_goal(user)
    return ProfileBundleResponse(
        profile=UserProfileResponse.model_validate(profile),
        active_goal=UserGoalResponse.model_validate(active_goal) if active_goal else None,
    )


def update_profile(db: Session, user: User, payload: UserProfileUpdate) -> UserProfile:
    """Apply partial updates to the user's profile and log weight changes."""
    profile = _require_profile(user)
    updates = payload.model_dump(exclude_unset=True)
    previous_weight = profile.weight_kg

    for field, value in updates.items():
        setattr(profile, field, value)

    if "weight_kg" in updates and updates["weight_kg"] is not None:
        if previous_weight is None or abs(updates["weight_kg"] - previous_weight) >= 0.05:
            db.add(WeightLog(user_id=user.id, weight_kg=updates["weight_kg"]))

    db.add(profile)
    db.commit()
    db.refresh(profile)
    return profile


def set_active_goal(db: Session, user: User, payload: UserGoalUpdate) -> UserGoal:
    """Deactivate any current goal and create a newly active goal row."""
    db.query(UserGoal).filter(
        UserGoal.user_id == user.id,
        UserGoal.is_active.is_(True),
    ).update({UserGoal.is_active: False}, synchronize_session=False)
    # Flush deactivation before inserting the new active row to satisfy partial unique index.
    db.flush()

    new_goal = UserGoal(
        user_id=user.id,
        goal_type=payload.goal_type,
        daily_calorie_target=payload.daily_calorie_target,
        daily_protein_g=payload.daily_protein_g,
        daily_carbs_g=payload.daily_carbs_g,
        daily_fat_g=payload.daily_fat_g,
        daily_water_ml=payload.daily_water_ml,
        target_workouts_per_week=payload.target_workouts_per_week,
        is_active=True,
    )
    db.add(new_goal)
    db.commit()
    db.refresh(new_goal)
    return new_goal


def preview_or_apply_recommended_goal(
    db: Session,
    user: User,
    payload: GoalCalculateRequest,
) -> SuggestedTargetsResponse:
    """Calculate recommended targets from profile metrics and optionally persist them."""
    profile = _require_profile(user)
    targets = calculate_recommended_targets(
        age=profile.age,
        gender=profile.gender,
        height_cm=profile.height_cm,
        weight_kg=profile.weight_kg,
        activity_level=profile.activity_level,
        goal_type=payload.goal_type,
    )

    applied_goal: UserGoal | None = None
    if payload.apply_immediately:
        applied_goal = set_active_goal(
            db,
            user,
            UserGoalUpdate(
                goal_type=payload.goal_type,
                daily_calorie_target=targets.daily_calorie_target,
                daily_protein_g=targets.daily_protein_g,
                daily_carbs_g=targets.daily_carbs_g,
                daily_fat_g=targets.daily_fat_g,
                daily_water_ml=targets.daily_water_ml,
                target_workouts_per_week=payload.target_workouts_per_week,
            ),
        )

    return SuggestedTargetsResponse(
        goal_type=payload.goal_type,
        daily_calorie_target=targets.daily_calorie_target,
        daily_protein_g=targets.daily_protein_g,
        daily_carbs_g=targets.daily_carbs_g,
        daily_fat_g=targets.daily_fat_g,
        daily_water_ml=targets.daily_water_ml,
        target_workouts_per_week=payload.target_workouts_per_week,
        used_defaults=targets.used_defaults,
        note=targets.note,
        applied_goal=UserGoalResponse.model_validate(applied_goal) if applied_goal else None,
    )


def add_weight_log(db: Session, user: User, payload: WeightLogCreate) -> WeightLog:
    """Record a new body weight check-in and synchronize the profile's latest weight."""
    profile = _require_profile(user)
    entry = WeightLog(user_id=user.id, weight_kg=payload.weight_kg)
    profile.weight_kg = payload.weight_kg
    db.add(entry)
    db.add(profile)
    db.commit()
    db.refresh(entry)
    return entry


def list_weight_logs(db: Session, user: User, limit: int = 30) -> list[WeightLog]:
    """Return recent weight check-ins ordered newest first."""
    return (
        db.query(WeightLog)
        .filter(WeightLog.user_id == user.id)
        .order_by(WeightLog.recorded_at.desc())
        .limit(limit)
        .all()
    )
