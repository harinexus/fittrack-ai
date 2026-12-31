from datetime import UTC, datetime

from fastapi import HTTPException, status
from sqlalchemy.orm import Session, joinedload

from app.models.user import User
from app.models.workout import Exercise, ExerciseRecord, WorkoutSession
from app.schemas.workout import (
    ExerciseRecordResponse,
    WorkoutSessionCreate,
    WorkoutSessionDetailResponse,
    WorkoutSessionResponse,
    WorkoutSessionUpdate,
)
from app.services.nutrition_math import estimate_exercise_calories
from app.services.pose_analysis import PUSHUP_THRESHOLDS, SQUAT_THRESHOLDS

DEFAULT_EXERCISES = [
    {
        "slug": "squat",
        "name": "Squats",
        "category": "strength_lower",
        "met_value": 5.0,
        "primary_muscles": ["quadriceps", "glutes", "hamstrings", "core"],
        "angle_thresholds": SQUAT_THRESHOLDS,
        "instructions": (
            "Stand sideways or at a 45-degree angle with your full body visible. "
            "Lower your hips until your knee angle reaches 95 degrees or less while "
            "keeping your chest upright, then return smoothly to standing."
        ),
    },
    {
        "slug": "pushup",
        "name": "Push-ups",
        "category": "strength_upper",
        "met_value": 3.8,
        "primary_muscles": ["chest", "triceps", "shoulders", "core"],
        "angle_thresholds": PUSHUP_THRESHOLDS,
        "instructions": (
            "Place your camera sideways to capture shoulder, elbow, wrist, hip, and ankle. "
            "Keep your body in a straight line and bend elbows to 95 degrees or less before "
            "pressing back up."
        ),
    },
]


def ensure_exercises_seeded(db: Session) -> None:
    """Seed core MVP exercises idempotently if missing."""
    if db.query(Exercise.id).count() >= len(DEFAULT_EXERCISES):
        return
    existing_slugs = {
        row[0] for row in db.query(Exercise.slug).all()
    }
    added = False
    for spec in DEFAULT_EXERCISES:
        if spec["slug"] not in existing_slugs:
            db.add(Exercise(**spec, is_active=True))
            added = True
    if added:
        db.commit()


def list_active_exercises(db: Session) -> list[Exercise]:
    """Return active exercises from the catalog, seeding defaults if needed."""
    ensure_exercises_seeded(db)
    return (
        db.query(Exercise)
        .filter(Exercise.is_active.is_(True))
        .order_by(Exercise.id.asc())
        .all()
    )


def _to_session_response(
    session: WorkoutSession,
    used_default_weight: bool = False,
) -> WorkoutSessionResponse:
    note = (
        "Estimated using MET formula with default 65 kg weight (add weight in Profile for personalized estimates)."
        if used_default_weight
        else "Estimated using MET × 3.5 × weight(kg) ÷ 200 × minutes; general wellness estimate."
    )
    return WorkoutSessionResponse(
        id=session.id,
        user_id=session.user_id,
        exercise_id=session.exercise_id,
        exercise_slug=session.exercise.slug,
        exercise_name=session.exercise.name,
        status=session.status,
        started_at=session.started_at,
        ended_at=session.ended_at,
        duration_seconds=session.duration_seconds,
        total_reps=session.total_reps,
        avg_form_score=session.avg_form_score,
        estimated_calories=session.estimated_calories,
        notes=session.notes,
        calorie_note=note,
    )


def start_workout_session(
    db: Session,
    user: User,
    payload: WorkoutSessionCreate,
) -> WorkoutSessionResponse:
    """Create a new in-progress workout session for an exercise."""
    ensure_exercises_seeded(db)
    exercise = (
        db.query(Exercise)
        .filter(Exercise.slug == payload.exercise_slug.strip().lower(), Exercise.is_active.is_(True))
        .first()
    )
    if exercise is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Exercise '{payload.exercise_slug}' not found.",
        )

    session = WorkoutSession(
        user_id=user.id,
        exercise_id=exercise.id,
        status="in_progress",
        duration_seconds=0,
        total_reps=0,
        avg_form_score=0.0,
        estimated_calories=0.0,
        notes=payload.notes,
    )
    db.add(session)
    db.commit()
    db.refresh(session)
    session.exercise = exercise
    used_default = user.profile is None or user.profile.weight_kg is None
    return _to_session_response(session, used_default_weight=used_default)


def update_workout_session(
    db: Session,
    user: User,
    session_id: int,
    payload: WorkoutSessionUpdate,
) -> WorkoutSessionDetailResponse:
    """Update workout progress or complete a session with deterministic MET calories."""
    session = (
        db.query(WorkoutSession)
        .options(joinedload(WorkoutSession.exercise), joinedload(WorkoutSession.records))
        .filter(WorkoutSession.id == session_id, WorkoutSession.user_id == user.id)
        .first()
    )
    if session is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Workout session not found.",
        )

    weight_kg = user.profile.weight_kg if user.profile else None
    used_default_weight = weight_kg is None
    calories = estimate_exercise_calories(
        met_value=session.exercise.met_value,
        weight_kg=weight_kg,
        duration_seconds=payload.duration_seconds,
    )

    session.status = payload.status
    session.duration_seconds = payload.duration_seconds
    session.total_reps = payload.total_reps
    session.avg_form_score = round(payload.avg_form_score, 1)
    session.estimated_calories = calories
    if payload.notes is not None:
        session.notes = payload.notes

    if payload.status in ("completed", "cancelled") and session.ended_at is None:
        session.ended_at = datetime.now(UTC)

    if payload.records:
        db.query(ExerciseRecord).filter(ExerciseRecord.session_id == session.id).delete()
        db.flush()
        for rec in payload.records:
            db.add(
                ExerciseRecord(
                    session_id=session.id,
                    rep_number=rec.rep_number,
                    min_angle=rec.min_angle,
                    max_angle=rec.max_angle,
                    form_score=rec.form_score,
                    feedback_code=rec.feedback_code,
                    feedback_message=rec.feedback_message,
                )
            )

    db.add(session)
    db.commit()
    db.refresh(session)

    base = _to_session_response(session, used_default_weight=used_default_weight)
    return WorkoutSessionDetailResponse(
        **base.model_dump(),
        records=[ExerciseRecordResponse.model_validate(r) for r in session.records],
    )


def list_workout_sessions(
    db: Session,
    user: User,
    limit: int = 20,
) -> list[WorkoutSessionResponse]:
    """Return user's workout sessions ordered newest first."""
    sessions = (
        db.query(WorkoutSession)
        .options(joinedload(WorkoutSession.exercise))
        .filter(WorkoutSession.user_id == user.id)
        .order_by(WorkoutSession.started_at.desc())
        .limit(limit)
        .all()
    )
    used_default = user.profile is None or user.profile.weight_kg is None
    return [_to_session_response(item, used_default_weight=used_default) for item in sessions]


def get_workout_session_detail(
    db: Session,
    user: User,
    session_id: int,
) -> WorkoutSessionDetailResponse:
    """Return a single workout session and its per-rep telemetry records."""
    session = (
        db.query(WorkoutSession)
        .options(joinedload(WorkoutSession.exercise), joinedload(WorkoutSession.records))
        .filter(WorkoutSession.id == session_id, WorkoutSession.user_id == user.id)
        .first()
    )
    if session is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Workout session not found.",
        )
    used_default = user.profile is None or user.profile.weight_kg is None
    base = _to_session_response(session, used_default_weight=used_default)
    return WorkoutSessionDetailResponse(
        **base.model_dump(),
        records=[ExerciseRecordResponse.model_validate(r) for r in session.records],
    )
