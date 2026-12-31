from fastapi import HTTPException, status
from sqlalchemy.orm import Session, joinedload

from app.core.security import create_access_token, hash_password, verify_password
from app.models.user import User, UserGoal, UserProfile, WeightLog
from app.schemas.auth import (
    TokenResponse,
    UserAccountResponse,
    UserGoalResponse,
    UserProfileResponse,
    UserRegisterRequest,
)
from app.services.nutrition_math import calculate_recommended_targets


def get_active_goal(user: User) -> UserGoal | None:
    """Return the user's currently active fitness goal, if any."""
    return next((goal for goal in user.goals if goal.is_active), None)


def build_user_account_response(user: User) -> UserAccountResponse:
    """Serialize a User ORM instance with profile and active goal."""
    active_goal = get_active_goal(user)
    return UserAccountResponse(
        id=user.id,
        email=user.email,
        is_active=user.is_active,
        created_at=user.created_at,
        profile=UserProfileResponse.model_validate(user.profile) if user.profile else None,
        active_goal=UserGoalResponse.model_validate(active_goal) if active_goal else None,
    )


def register_user(db: Session, payload: UserRegisterRequest) -> TokenResponse:
    """Register a new user, profile, initial goal targets, and baseline weight log."""
    normalized_email = payload.email.strip().lower()
    existing = db.query(User).filter(User.email == normalized_email).first()
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        )

    user = User(
        email=normalized_email,
        password_hash=hash_password(payload.password),
        is_active=True,
    )
    db.add(user)
    db.flush()

    profile = UserProfile(
        user_id=user.id,
        name=payload.name,
        age=payload.age,
        gender=payload.gender,
        height_cm=payload.height_cm,
        weight_kg=payload.weight_kg,
        activity_level=payload.activity_level,
        dietary_preference=payload.dietary_preference,
        allergies=payload.allergies,
        preferred_language=payload.preferred_language,
    )
    db.add(profile)

    targets = calculate_recommended_targets(
        age=payload.age,
        gender=payload.gender,
        height_cm=payload.height_cm,
        weight_kg=payload.weight_kg,
        activity_level=payload.activity_level,
        goal_type=payload.fitness_goal,
    )
    goal = UserGoal(
        user_id=user.id,
        goal_type=payload.fitness_goal,
        daily_calorie_target=targets.daily_calorie_target,
        daily_protein_g=targets.daily_protein_g,
        daily_carbs_g=targets.daily_carbs_g,
        daily_fat_g=targets.daily_fat_g,
        daily_water_ml=targets.daily_water_ml,
        target_workouts_per_week=4,
        is_active=True,
    )
    db.add(goal)

    if payload.weight_kg is not None:
        db.add(WeightLog(user_id=user.id, weight_kg=payload.weight_kg))

    db.commit()

    hydrated_user = (
        db.query(User)
        .options(joinedload(User.profile), joinedload(User.goals))
        .filter(User.id == user.id)
        .one()
    )
    token = create_access_token(subject=hydrated_user.id)
    return TokenResponse(
        access_token=token,
        user=build_user_account_response(hydrated_user),
    )


def authenticate_user(db: Session, email: str, password: str) -> TokenResponse:
    """Validate credentials and issue a signed JWT access token."""
    normalized_email = email.strip().lower()
    user = (
        db.query(User)
        .options(joinedload(User.profile), joinedload(User.goals))
        .filter(User.email == normalized_email)
        .first()
    )
    if user is None or not verify_password(password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This account is currently inactive.",
        )

    token = create_access_token(subject=user.id)
    return TokenResponse(
        access_token=token,
        user=build_user_account_response(user),
    )


def update_user_password(
    db: Session,
    user: User,
    current_password: str,
    new_password: str,
) -> None:
    """Verify current password and securely store the updated password hash."""
    if not verify_password(current_password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Current password is incorrect.",
        )
    if current_password == new_password:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="New password must be different from the current password.",
        )
    user.password_hash = hash_password(new_password)
    db.add(user)
    db.commit()
