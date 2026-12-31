from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import get_current_user
from app.models.user import User
from app.schemas.workout import (
    ExerciseResponse,
    WorkoutSessionCreate,
    WorkoutSessionDetailResponse,
    WorkoutSessionResponse,
    WorkoutSessionUpdate,
)
from app.services.workout_service import (
    get_workout_session_detail,
    list_active_exercises,
    list_workout_sessions,
    start_workout_session,
    update_workout_session,
)

exercises_router = APIRouter(prefix="/exercises", tags=["Exercises"])
workouts_router = APIRouter(prefix="/workouts", tags=["Workouts"])


@exercises_router.get("", response_model=list[ExerciseResponse])
def get_exercises(
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
) -> list[ExerciseResponse]:
    """List supported exercises with MET values and pose threshold specs."""
    exercises = list_active_exercises(db)
    return [ExerciseResponse.model_validate(item) for item in exercises]


@workouts_router.post(
    "/sessions",
    response_model=WorkoutSessionResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_workout_session(
    payload: WorkoutSessionCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> WorkoutSessionResponse:
    """Start a new workout session."""
    return start_workout_session(db, current_user, payload)


@workouts_router.patch("/sessions/{session_id}", response_model=WorkoutSessionDetailResponse)
def patch_workout_session(
    session_id: int,
    payload: WorkoutSessionUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> WorkoutSessionDetailResponse:
    """Pause, resume, complete, or cancel a workout session."""
    return update_workout_session(db, current_user, session_id, payload)


@workouts_router.get("/sessions", response_model=list[WorkoutSessionResponse])
def get_workout_sessions(
    limit: int = Query(default=20, ge=1, le=100),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[WorkoutSessionResponse]:
    """Retrieve the authenticated user's workout session history."""
    return list_workout_sessions(db, current_user, limit=limit)


@workouts_router.get("/sessions/{session_id}", response_model=WorkoutSessionDetailResponse)
def get_single_workout_session(
    session_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> WorkoutSessionDetailResponse:
    """Retrieve a single workout session with per-rep form records."""
    return get_workout_session_detail(db, current_user, session_id)
