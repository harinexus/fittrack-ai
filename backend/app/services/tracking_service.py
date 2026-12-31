from datetime import UTC, date, datetime, time, timedelta

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.models.food import FoodLog
from app.models.tracking import CalorieLog, WaterLog
from app.models.user import User, UserGoal
from app.models.workout import WorkoutSession
from app.schemas.tracking import (
    DailyNutritionTrackingResponse,
    DailyWaterSummaryResponse,
    NutritionRangePoint,
    WaterHistoryDay,
    WaterLogCreate,
    WaterLogResponse,
)
from app.services.auth_service import get_active_goal
from app.services.nutrition_math import calculate_recommended_targets


def _day_bounds(target_date: date) -> tuple[datetime, datetime]:
    start = datetime.combine(target_date, time.min, tzinfo=UTC)
    return start, start + timedelta(days=1)


def _get_targets(user: User) -> tuple[int, int, int, int, int]:
    active_goal = get_active_goal(user)
    if active_goal:
        return (
            active_goal.daily_calorie_target,
            active_goal.daily_protein_g,
            active_goal.daily_carbs_g,
            active_goal.daily_fat_g,
            active_goal.daily_water_ml,
        )
    return 2000, 75, 250, 60, 2500


def sync_calorie_log_for_date(db: Session, user: User, target_date: date) -> CalorieLog:
    """Compute real daily totals from food, workout, and water tables and upsert CalorieLog."""
    day_start, day_end = _day_bounds(target_date)
    calorie_target, _, _, _, _ = _get_targets(user)

    foods = (
        db.query(FoodLog)
        .filter(
            FoodLog.user_id == user.id,
            FoodLog.logged_at >= day_start,
            FoodLog.logged_at < day_end,
        )
        .all()
    )
    workouts = (
        db.query(WorkoutSession)
        .filter(
            WorkoutSession.user_id == user.id,
            WorkoutSession.status == "completed",
            WorkoutSession.started_at >= day_start,
            WorkoutSession.started_at < day_end,
        )
        .all()
    )
    waters = (
        db.query(WaterLog)
        .filter(
            WaterLog.user_id == user.id,
            WaterLog.logged_at >= day_start,
            WaterLog.logged_at < day_end,
        )
        .all()
    )

    calories_consumed = round(sum(f.calories for f in foods), 1)
    protein_g = round(sum(f.protein_g for f in foods), 1)
    carbs_g = round(sum(f.carbs_g for f in foods), 1)
    fat_g = round(sum(f.fat_g for f in foods), 1)
    exercise_burn = round(sum(w.estimated_calories for w in workouts), 1)
    water_ml = int(sum(w.amount_ml for w in waters))

    existing = (
        db.query(CalorieLog)
        .filter(CalorieLog.user_id == user.id, CalorieLog.log_date == target_date)
        .first()
    )
    if existing is None:
        existing = CalorieLog(
            user_id=user.id,
            log_date=target_date,
            calorie_target=calorie_target,
            calories_consumed=calories_consumed,
            exercise_calories_burned=exercise_burn,
            protein_g=protein_g,
            carbs_g=carbs_g,
            fat_g=fat_g,
            water_ml=water_ml,
        )
    else:
        existing.calorie_target = calorie_target
        existing.calories_consumed = calories_consumed
        existing.exercise_calories_burned = exercise_burn
        existing.protein_g = protein_g
        existing.carbs_g = carbs_g
        existing.fat_g = fat_g
        existing.water_ml = water_ml

    db.add(existing)
    db.commit()
    db.refresh(existing)
    return existing


def log_water_intake(db: Session, user: User, payload: WaterLogCreate) -> WaterLogResponse:
    """Record a water intake log entry and refresh daily rollup."""
    logged_at = payload.logged_at or datetime.now(UTC)
    entry = WaterLog(
        user_id=user.id,
        amount_ml=payload.amount_ml,
        logged_at=logged_at,
    )
    db.add(entry)
    db.commit()
    db.refresh(entry)
    sync_calorie_log_for_date(db, user, entry.logged_at.date())
    return WaterLogResponse.model_validate(entry)


def delete_water_entry(db: Session, user: User, entry_id: int) -> None:
    """Delete a water intake entry owned by the authenticated user."""
    entry = (
        db.query(WaterLog)
        .filter(WaterLog.id == entry_id, WaterLog.user_id == user.id)
        .first()
    )
    if entry is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Water log entry not found.",
        )
    entry_date = entry.logged_at.date()
    db.delete(entry)
    db.commit()
    sync_calorie_log_for_date(db, user, entry_date)


def update_water_goal(db: Session, user: User, daily_water_ml: int) -> int:
    """Update the user's active daily hydration target in milliliters."""
    active_goal = get_active_goal(user)
    if active_goal is None:
        profile = user.profile
        rec = calculate_recommended_targets(
            age=profile.age if profile else None,
            gender=profile.gender if profile else None,
            height_cm=profile.height_cm if profile else None,
            weight_kg=profile.weight_kg if profile else None,
            activity_level=profile.activity_level if profile else "moderate",
            goal_type="general_fitness",
        )
        active_goal = UserGoal(
            user_id=user.id,
            goal_type="general_fitness",
            daily_calorie_target=rec.daily_calorie_target,
            daily_protein_g=rec.daily_protein_g,
            daily_carbs_g=rec.daily_carbs_g,
            daily_fat_g=rec.daily_fat_g,
            daily_water_ml=daily_water_ml,
            target_workouts_per_week=4,
            is_active=True,
        )
    else:
        active_goal.daily_water_ml = daily_water_ml

    db.add(active_goal)
    db.commit()
    return active_goal.daily_water_ml


def get_daily_water_summary(
    db: Session,
    user: User,
    target_date: date | None = None,
) -> DailyWaterSummaryResponse:
    """Return daily hydration totals, remaining target, and log entries."""
    day = target_date or datetime.now(UTC).date()
    day_start, day_end = _day_bounds(day)
    _, _, _, _, water_goal = _get_targets(user)

    entries = (
        db.query(WaterLog)
        .filter(
            WaterLog.user_id == user.id,
            WaterLog.logged_at >= day_start,
            WaterLog.logged_at < day_end,
        )
        .order_by(WaterLog.logged_at.desc())
        .all()
    )
    total_ml = int(sum(e.amount_ml for e in entries))
    remaining_ml = max(0, water_goal - total_ml)
    pct = round(min(100.0, (total_ml / water_goal) * 100.0), 1) if water_goal > 0 else 0.0

    return DailyWaterSummaryResponse(
        summary_date=day,
        daily_water_goal_ml=water_goal,
        total_consumed_ml=total_ml,
        remaining_ml=remaining_ml,
        completion_percent=pct,
        entries=[WaterLogResponse.model_validate(e) for e in entries],
    )


def get_water_history(
    db: Session,
    user: User,
    days: int = 7,
) -> list[WaterHistoryDay]:
    """Return daily hydration totals across the past N days including zero-log days."""
    end_day = datetime.now(UTC).date()
    start_day = end_day - timedelta(days=days - 1)
    start_dt, _ = _day_bounds(start_day)
    _, end_dt = _day_bounds(end_day)
    _, _, _, _, water_goal = _get_targets(user)

    rows = (
        db.query(WaterLog)
        .filter(
            WaterLog.user_id == user.id,
            WaterLog.logged_at >= start_dt,
            WaterLog.logged_at < end_dt,
        )
        .all()
    )
    totals_by_day: dict[date, int] = {}
    for row in rows:
        d = row.logged_at.date()
        totals_by_day[d] = totals_by_day.get(d, 0) + row.amount_ml

    return [
        WaterHistoryDay(
            log_date=start_day + timedelta(days=offset),
            total_ml=totals_by_day.get(start_day + timedelta(days=offset), 0),
            goal_ml=water_goal,
        )
        for offset in range(days)
    ]


def get_daily_nutrition_tracking(
    db: Session,
    user: User,
    target_date: date | None = None,
) -> DailyNutritionTrackingResponse:
    """Return daily calorie intake, separate MET workout burn, macros, and hydration."""
    day = target_date or datetime.now(UTC).date()
    rollup = sync_calorie_log_for_date(db, user, day)
    calorie_target, protein_target, carbs_target, fat_target, water_target = _get_targets(user)

    day_start, day_end = _day_bounds(day)
    foods = (
        db.query(FoodLog)
        .filter(
            FoodLog.user_id == user.id,
            FoodLog.logged_at >= day_start,
            FoodLog.logged_at < day_end,
        )
        .all()
    )
    meal_breakdown = {"breakfast": 0.0, "lunch": 0.0, "dinner": 0.0, "snacks": 0.0}
    for f in foods:
        if f.meal_category in meal_breakdown:
            meal_breakdown[f.meal_category] = round(
                meal_breakdown[f.meal_category] + f.calories,
                1,
            )

    return DailyNutritionTrackingResponse(
        summary_date=day,
        calorie_target=calorie_target,
        calories_consumed=rollup.calories_consumed,
        remaining_calories=round(calorie_target - rollup.calories_consumed, 1),
        exercise_calories_burned=rollup.exercise_calories_burned,
        protein_target_g=protein_target,
        protein_consumed_g=rollup.protein_g,
        carbs_target_g=carbs_target,
        carbs_consumed_g=rollup.carbs_g,
        fat_target_g=fat_target,
        fat_consumed_g=rollup.fat_g,
        water_target_ml=water_target,
        water_consumed_ml=rollup.water_ml,
        meal_breakdown=meal_breakdown,
        energy_note=(
            "Food intake and exercise expenditure are kept separate. Exercise calories "
            "are MET estimates and do not represent total daily energy expenditure (TDEE)."
        ),
    )


def get_nutrition_range(
    db: Session,
    user: User,
    days: int = 7,
) -> list[NutritionRangePoint]:
    """Return multi-day nutrition, workout burn, and hydration series for charts."""
    end_day = datetime.now(UTC).date()
    start_day = end_day - timedelta(days=days - 1)
    start_dt, _ = _day_bounds(start_day)
    _, end_dt = _day_bounds(end_day)
    calorie_target, _, _, _, _ = _get_targets(user)

    foods = (
        db.query(FoodLog)
        .filter(
            FoodLog.user_id == user.id,
            FoodLog.logged_at >= start_dt,
            FoodLog.logged_at < end_dt,
        )
        .all()
    )
    workouts = (
        db.query(WorkoutSession)
        .filter(
            WorkoutSession.user_id == user.id,
            WorkoutSession.status == "completed",
            WorkoutSession.started_at >= start_dt,
            WorkoutSession.started_at < end_dt,
        )
        .all()
    )
    waters = (
        db.query(WaterLog)
        .filter(
            WaterLog.user_id == user.id,
            WaterLog.logged_at >= start_dt,
            WaterLog.logged_at < end_dt,
        )
        .all()
    )

    food_by_day: dict[date, list[FoodLog]] = {}
    for f in foods:
        food_by_day.setdefault(f.logged_at.date(), []).append(f)

    burn_by_day: dict[date, float] = {}
    for w in workouts:
        d = w.started_at.date()
        burn_by_day[d] = round(burn_by_day.get(d, 0.0) + w.estimated_calories, 1)

    water_by_day: dict[date, int] = {}
    for wl in waters:
        d = wl.logged_at.date()
        water_by_day[d] = water_by_day.get(d, 0) + wl.amount_ml

    points: list[NutritionRangePoint] = []
    for offset in range(days):
        d = start_day + timedelta(days=offset)
        day_foods = food_by_day.get(d, [])
        points.append(
            NutritionRangePoint(
                log_date=d,
                calorie_target=calorie_target,
                calories_consumed=round(sum(f.calories for f in day_foods), 1),
                exercise_calories_burned=burn_by_day.get(d, 0.0),
                protein_g=round(sum(f.protein_g for f in day_foods), 1),
                carbs_g=round(sum(f.carbs_g for f in day_foods), 1),
                fat_g=round(sum(f.fat_g for f in day_foods), 1),
                water_ml=water_by_day.get(d, 0),
            )
        )
    return points
