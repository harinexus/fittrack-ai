from datetime import UTC, datetime, time, timedelta

from sqlalchemy.orm import Session, joinedload

from app.models.food import FoodLog
from app.models.tracking import WaterLog
from app.models.user import User, WeightLog
from app.models.workout import WorkoutSession
from app.schemas.auth import UserGoalResponse, UserProfileResponse
from app.schemas.dashboard import (
    BmiSummary,
    DailyNutritionSnapshot,
    DashboardSummaryResponse,
    ModuleAvailability,
    WeeklyActivitySnapshot,
)
from app.schemas.profile import WeightLogResponse
from app.services.auth_service import get_active_goal
from app.services.profile_service import _require_profile


def compute_bmi(weight_kg: float | None, height_cm: float | None) -> BmiSummary:
    """Compute BMI and standard WHO classification when weight and height are provided."""
    if not weight_kg or not height_cm or height_cm <= 0:
        return BmiSummary(bmi=None, category=None)

    height_m = height_cm / 100.0
    bmi_val = round(weight_kg / (height_m * height_m), 1)

    if bmi_val < 18.5:
        category = "Underweight"
    elif bmi_val < 25.0:
        category = "Normal weight"
    elif bmi_val < 30.0:
        category = "Overweight"
    else:
        category = "Obesity range"

    return BmiSummary(bmi=bmi_val, category=category)


def get_dashboard_summary(db: Session, user: User) -> DashboardSummaryResponse:
    """Assemble live dashboard data strictly from persisted PostgreSQL records."""
    profile = _require_profile(user)
    active_goal = get_active_goal(user)

    weight_rows = (
        db.query(WeightLog)
        .filter(WeightLog.user_id == user.id)
        .order_by(WeightLog.recorded_at.asc())
        .limit(30)
        .all()
    )

    today = datetime.now(UTC).date()
    today_start = datetime.combine(today, time.min, tzinfo=UTC)
    week_start = today_start - timedelta(days=today.weekday())

    completed_week_sessions = (
        db.query(WorkoutSession)
        .options(joinedload(WorkoutSession.exercise))
        .filter(
            WorkoutSession.user_id == user.id,
            WorkoutSession.status == "completed",
            WorkoutSession.started_at >= week_start,
        )
        .order_by(WorkoutSession.started_at.desc())
        .all()
    )

    recent_completed = (
        db.query(WorkoutSession)
        .options(joinedload(WorkoutSession.exercise))
        .filter(
            WorkoutSession.user_id == user.id,
            WorkoutSession.status == "completed",
        )
        .order_by(WorkoutSession.started_at.desc())
        .limit(5)
        .all()
    )

    today_exercise_burn = round(
        sum(
            s.estimated_calories
            for s in completed_week_sessions
            if s.started_at >= today_start
        ),
        1,
    )
    weekly_reps = sum(s.total_reps for s in completed_week_sessions)
    weekly_minutes = round(sum(s.duration_seconds for s in completed_week_sessions) / 60)

    recent_workouts_payload = [
        {
            "id": s.id,
            "exercise_slug": s.exercise.slug,
            "exercise_name": s.exercise.name,
            "started_at": s.started_at.isoformat(),
            "duration_seconds": s.duration_seconds,
            "total_reps": s.total_reps,
            "avg_form_score": s.avg_form_score,
            "estimated_calories": s.estimated_calories,
        }
        for s in recent_completed
    ]

    calorie_target = active_goal.daily_calorie_target if active_goal else 2000
    protein_target = active_goal.daily_protein_g if active_goal else 75
    carbs_target = active_goal.daily_carbs_g if active_goal else 250
    fat_target = active_goal.daily_fat_g if active_goal else 60
    water_target = active_goal.daily_water_ml if active_goal else 2500
    workouts_target = active_goal.target_workouts_per_week if active_goal else 4

    # Today's food diary aggregation
    today_end = today_start + timedelta(days=1)
    today_food_logs = (
        db.query(FoodLog)
        .filter(
            FoodLog.user_id == user.id,
            FoodLog.logged_at >= today_start,
            FoodLog.logged_at < today_end,
        )
        .order_by(FoodLog.logged_at.desc())
        .all()
    )

    calories_consumed = round(sum(entry.calories for entry in today_food_logs), 1)
    protein_consumed = round(sum(entry.protein_g for entry in today_food_logs), 1)
    carbs_consumed = round(sum(entry.carbs_g for entry in today_food_logs), 1)
    fat_consumed = round(sum(entry.fat_g for entry in today_food_logs), 1)

    today_waters = (
        db.query(WaterLog)
        .filter(
            WaterLog.user_id == user.id,
            WaterLog.logged_at >= today_start,
            WaterLog.logged_at < today_end,
        )
        .all()
    )
    water_consumed_ml = int(sum(w.amount_ml for w in today_waters))

    recent_food_payload = [
        {
            "id": entry.id,
            "food_name": entry.food_name,
            "meal_category": entry.meal_category,
            "serving_quantity": entry.serving_quantity,
            "serving_unit": entry.serving_unit,
            "calories": entry.calories,
            "protein_g": entry.protein_g,
            "logged_at": entry.logged_at.isoformat(),
        }
        for entry in today_food_logs[:5]
    ]

    return DashboardSummaryResponse(
        generated_at=datetime.now(UTC),
        user_email=user.email,
        profile=UserProfileResponse.model_validate(profile),
        active_goal=UserGoalResponse.model_validate(active_goal) if active_goal else None,
        bmi_summary=compute_bmi(profile.weight_kg, profile.height_cm),
        daily_nutrition=DailyNutritionSnapshot(
            summary_date=today,
            calorie_target=calorie_target,
            calories_consumed=calories_consumed,
            exercise_calories_burned=today_exercise_burn,
            remaining_calories=round(calorie_target - calories_consumed, 1),
            protein_target_g=protein_target,
            protein_consumed_g=protein_consumed,
            carbs_target_g=carbs_target,
            carbs_consumed_g=carbs_consumed,
            fat_target_g=fat_target,
            fat_consumed_g=fat_consumed,
            water_target_ml=water_target,
            water_consumed_ml=water_consumed_ml,
        ),
        weekly_activity=WeeklyActivitySnapshot(
            target_workouts_per_week=workouts_target,
            workouts_completed=len(completed_week_sessions),
            total_reps=weekly_reps,
            total_workout_minutes=weekly_minutes,
        ),
        weight_history=[WeightLogResponse.model_validate(row) for row in weight_rows],
        recent_workouts=recent_workouts_payload,
        recent_food_logs=recent_food_payload,
        modules=ModuleAvailability(
            workout_tracker=True,
            food_diary=True,
            diet_planner=True,
            calorie_and_water_tracker=True,
            notifications=True,
            food_recognition=True,
            ai_assistant_and_reports=True,
        ),
        disclaimer=(
            "Targets and wellness metrics are general estimates, not medical advice. "
            "Food intake and exercise expenditure are tracked separately."
        ),
    )
