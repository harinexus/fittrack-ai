from datetime import UTC, date, datetime, time, timedelta
import math

import numpy as np
import pandas as pd
from sklearn.linear_model import LinearRegression
from sqlalchemy.orm import Session

from app.core.rate_limit import ai_rate_limiter
from app.models.food import FoodLog
from app.models.report import WeeklyReport
from app.models.tracking import WaterLog
from app.models.user import User, WeightLog
from app.models.workout import WorkoutSession
from app.schemas.reports import (
    CorrelationAnalysisResponse,
    CorrelationInsight,
    DailyReportPoint,
    ReportsOverviewResponse,
    WeeklyReportResponse,
)
from app.services import gemini_service
from app.services.tracking_service import _get_targets


def _build_window_dataframe(
    db: Session,
    user: User,
    window_days: int,
) -> tuple[pd.DataFrame, list[WorkoutSession], list[WeightLog]]:
    end_day = datetime.now(UTC).date()
    start_day = end_day - timedelta(days=window_days - 1)
    start_dt = datetime.combine(start_day, time.min, tzinfo=UTC)
    end_dt = datetime.combine(end_day + timedelta(days=1), time.min, tzinfo=UTC)
    cal_target, _, _, _, _ = _get_targets(user)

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
    weights = (
        db.query(WeightLog)
        .filter(
            WeightLog.user_id == user.id,
            WeightLog.recorded_at >= start_dt,
            WeightLog.recorded_at < end_dt,
        )
        .order_by(WeightLog.recorded_at.asc())
        .all()
    )

    days = [start_day + timedelta(days=i) for i in range(window_days)]
    records: dict[date, dict] = {
        d: {
            "log_date": d,
            "calories_consumed": 0.0,
            "calorie_target": cal_target,
            "exercise_calories_burned": 0.0,
            "workout_minutes": 0,
            "workouts_count": 0,
            "total_reps": 0,
            "protein_g": 0.0,
            "carbs_g": 0.0,
            "fat_g": 0.0,
            "water_ml": 0,
            "has_food": False,
        }
        for d in days
    }

    for f in foods:
        d = f.logged_at.date()
        if d in records:
            records[d]["calories_consumed"] += f.calories
            records[d]["protein_g"] += f.protein_g
            records[d]["carbs_g"] += f.carbs_g
            records[d]["fat_g"] += f.fat_g
            records[d]["has_food"] = True

    for w in workouts:
        d = w.started_at.date()
        if d in records:
            records[d]["exercise_calories_burned"] += w.estimated_calories
            records[d]["workout_minutes"] += round(w.duration_seconds / 60)
            records[d]["workouts_count"] += 1
            records[d]["total_reps"] += w.total_reps

    for wl in waters:
        d = wl.logged_at.date()
        if d in records:
            records[d]["water_ml"] += wl.amount_ml

    df = pd.DataFrame(list(records.values()))
    return df, workouts, weights


def _safe_pearson(df: pd.DataFrame, col_a: str, col_b: str) -> float | None:
    if len(df) < 5:
        return None
    if float(df[col_a].std(ddof=0)) < 1e-6 or float(df[col_b].std(ddof=0)) < 1e-6:
        return None
    r = float(df[col_a].corr(df[col_b]))
    if math.isnan(r):
        return None
    return round(r, 2)


def compute_correlation_analysis(
    db: Session,
    user: User,
    window_days: int = 30,
) -> CorrelationAnalysisResponse:
    """Analyze workout & nutrition consistency, weight trends, and non-causal correlations."""
    df, _, weights = _build_window_dataframe(db, user, window_days)
    cal_target, prot_target, _, _, water_target = _get_targets(user)
    active_goal = next((g for g in user.goals if g.is_active), None)
    weekly_workout_target = active_goal.target_workouts_per_week if active_goal else 4

    logged_food_df = df[df["has_food"]]
    logged_food_days = int(len(logged_food_df))
    workout_days = int((df["workouts_count"] > 0).sum())
    water_days = int((df["water_ml"] > 0).sum())
    total_workouts = int(df["workouts_count"].sum())

    expected_workouts = max(1.0, (weekly_workout_target / 7.0) * window_days)
    workout_consistency = round(min(100.0, (total_workouts / expected_workouts) * 100.0), 1)

    protein_adherence: float | None = None
    calorie_adherence: float | None = None
    if logged_food_days > 0:
        avg_prot = float(logged_food_df["protein_g"].mean())
        protein_adherence = round(min(120.0, (avg_prot / max(1, prot_target)) * 100.0), 1)
        avg_cal_diff_ratio = float(
            (logged_food_df["calories_consumed"] - cal_target).abs().mean()
            / max(1, cal_target)
        )
        calorie_adherence = round(max(0.0, (1.0 - avg_cal_diff_ratio) * 100.0), 1)

    hydrated_days = int((df["water_ml"] >= water_target * 0.8).sum())
    hydration_adherence = round((hydrated_days / max(1, window_days)) * 100.0, 1)

    weight_change: float | None = None
    weight_slope: float | None = None
    if len(weights) >= 2:
        weight_change = round(weights[-1].weight_kg - weights[0].weight_kg, 2)
        x = np.arange(len(weights), dtype=np.float64).reshape(-1, 1)
        y = np.array([w.weight_kg for w in weights], dtype=np.float64)
        reg = LinearRegression().fit(x, y)
        weight_slope = round(float(reg.coef_[0]), 3)

    insights: list[CorrelationInsight] = []
    if logged_food_days >= 5:
        r_wp = _safe_pearson(logged_food_df, "workout_minutes", "protein_g")
        insights.append(
            CorrelationInsight(
                metric_pair="Workout Duration vs. Protein Intake",
                correlation_r=r_wp,
                sample_days=logged_food_days,
                observation=(
                    f"Pearson r = {r_wp} across {logged_food_days} logged days."
                    if r_wp is not None
                    else "Not enough variation across logged workout/protein days to compute correlation."
                ),
            )
        )
        r_hw = _safe_pearson(df[df["water_ml"] > 0], "water_ml", "workout_minutes")
        insights.append(
            CorrelationInsight(
                metric_pair="Hydration vs. Workout Duration",
                correlation_r=r_hw,
                sample_days=water_days,
                observation=(
                    f"Pearson r = {r_hw} across {water_days} hydrated days."
                    if r_hw is not None
                    else "Not enough variation across hydration and workout days yet."
                ),
            )
        )
    else:
        insights.append(
            CorrelationInsight(
                metric_pair="Workout & Nutrition Pattern",
                correlation_r=None,
                sample_days=logged_food_days,
                observation=(
                    f"Currently {logged_food_days} food day(s) and {workout_days} workout day(s) "
                    "recorded in this window. Log at least 5 days of meals and workouts to compute "
                    "statistical correlations."
                ),
            )
        )

    suggestions: list[str] = []
    if total_workouts == 0:
        suggestions.append(
            "No completed workouts recorded in this window — try a short Squats or Push-ups session in AI Workout Tracker."
        )
    elif workout_consistency < 70.0:
        suggestions.append(
            f"Workout consistency is {workout_consistency}% of your {weekly_workout_target}/week target; scheduling fixed days can help."
        )
    else:
        suggestions.append(
            f"Strong workout consistency ({workout_consistency}% of target across {total_workouts} session(s))."
        )

    if protein_adherence is not None and protein_adherence < 80.0:
        suggestions.append(
            f"Average protein intake is {protein_adherence}% of your {prot_target}g goal — consider adding Sambar, Sundal, Paneer, Tofu, or Eggs."
        )
    elif protein_adherence is not None:
        suggestions.append(f"Protein intake is tracking well ({protein_adherence}% of target on logged days).")

    if hydration_adherence < 60.0:
        suggestions.append(
            f"Hydration reached ≥80% of your {water_target} ml goal on {hydrated_days} of {window_days} days."
        )

    return CorrelationAnalysisResponse(
        window_days=window_days,
        logged_food_days=logged_food_days,
        workout_days=workout_days,
        water_days=water_days,
        workout_consistency_percent=workout_consistency,
        protein_adherence_percent=protein_adherence,
        calorie_adherence_percent=calorie_adherence,
        hydration_adherence_percent=hydration_adherence,
        weight_change_kg=weight_change,
        weight_trend_slope_kg_per_checkin=weight_slope,
        insights=insights,
        suggestions=suggestions,
        causation_disclaimer=(
            "Observational pattern summary computed strictly from your recorded FitTrack AI "
            "data — correlation does not prove causation, and estimates are not medical advice."
        ),
    )


def get_reports_overview(
    db: Session,
    user: User,
    window_days: int = 14,
) -> ReportsOverviewResponse:
    """Return multi-day workout/nutrition time series alongside correlation analytics."""
    df, workouts, _ = _build_window_dataframe(db, user, window_days)
    correlation = compute_correlation_analysis(db, user, window_days=window_days)

    form_scores = [w.avg_form_score for w in workouts if w.avg_form_score > 0]
    avg_form = round(sum(form_scores) / len(form_scores), 1) if form_scores else None

    food_days_df = df[df["has_food"]]
    water_days_df = df[df["water_ml"] > 0]

    series = [
        DailyReportPoint(
            log_date=row["log_date"],
            calories_consumed=round(float(row["calories_consumed"]), 1),
            calorie_target=int(row["calorie_target"]),
            exercise_calories_burned=round(float(row["exercise_calories_burned"]), 1),
            workout_minutes=int(row["workout_minutes"]),
            workouts_count=int(row["workouts_count"]),
            total_reps=int(row["total_reps"]),
            protein_g=round(float(row["protein_g"]), 1),
            carbs_g=round(float(row["carbs_g"]), 1),
            fat_g=round(float(row["fat_g"]), 1),
            water_ml=int(row["water_ml"]),
        )
        for _, row in df.iterrows()
    ]

    return ReportsOverviewResponse(
        window_days=window_days,
        total_workouts=int(df["workouts_count"].sum()),
        total_reps=int(df["total_reps"].sum()),
        total_workout_minutes=int(df["workout_minutes"].sum()),
        avg_form_score=avg_form,
        avg_daily_calories=round(float(food_days_df["calories_consumed"].mean()), 1)
        if len(food_days_df) > 0
        else 0.0,
        avg_daily_protein_g=round(float(food_days_df["protein_g"].mean()), 1)
        if len(food_days_df) > 0
        else 0.0,
        avg_daily_water_ml=round(float(water_days_df["water_ml"].mean()), 1)
        if len(water_days_df) > 0
        else 0.0,
        daily_series=series,
        correlation=correlation,
    )


def generate_weekly_report(db: Session, user: User) -> WeeklyReportResponse:
    """Compute weekly summary from real DB records and save/update WeeklyReport snapshot."""
    ai_rate_limiter.check_or_raise(f"report:{user.id}")
    today = datetime.now(UTC).date()
    week_start = today - timedelta(days=today.weekday())
    week_end = week_start + timedelta(days=6)
    days_elapsed = (today - week_start).days + 1

    overview = get_reports_overview(db, user, window_days=max(1, days_elapsed))
    corr_dict = overview.correlation.model_dump()

    metrics_snapshot = {
        "week_start": week_start.isoformat(),
        "week_end": week_end.isoformat(),
        "workouts_completed": overview.total_workouts,
        "total_reps": overview.total_reps,
        "total_workout_minutes": overview.total_workout_minutes,
        "avg_form_score": overview.avg_form_score,
        "avg_daily_calories_on_logged_days": overview.avg_daily_calories,
        "avg_daily_protein_g": overview.avg_daily_protein_g,
        "avg_daily_water_ml": overview.avg_daily_water_ml,
        "workout_consistency_percent": overview.correlation.workout_consistency_percent,
        "protein_adherence_percent": overview.correlation.protein_adherence_percent,
    }

    ai_summary = gemini_service.explain_weekly_progress(metrics_snapshot=metrics_snapshot)
    if ai_summary:
        summary_text = ai_summary
        source = "gemini_grounded"
    else:
        summary_text = (
            f"Week of {week_start.isoformat()} to {week_end.isoformat()}: "
            f"Completed {overview.total_workouts} workout(s) totaling {overview.total_reps} reps "
            f"({overview.total_workout_minutes} min). "
            f"On logged days, average intake was {overview.avg_daily_calories} kcal and "
            f"{overview.avg_daily_protein_g}g protein; average hydration was "
            f"{overview.avg_daily_water_ml} ml. "
            + " ".join(overview.correlation.suggestions)
        )
        source = "deterministic_fallback"

    existing = (
        db.query(WeeklyReport)
        .filter(
            WeeklyReport.user_id == user.id,
            WeeklyReport.week_start_date == week_start,
        )
        .first()
    )
    if existing is None:
        existing = WeeklyReport(
            user_id=user.id,
            week_start_date=week_start,
            week_end_date=week_end,
            workouts_completed=overview.total_workouts,
            total_reps=overview.total_reps,
            total_workout_minutes=overview.total_workout_minutes,
            avg_calories_consumed=overview.avg_daily_calories,
            avg_protein_g=overview.avg_daily_protein_g,
            avg_water_ml=overview.avg_daily_water_ml,
            correlation_metrics=corr_dict,
            summary_text=summary_text,
            generation_source=source,
        )
    else:
        existing.week_end_date = week_end
        existing.workouts_completed = overview.total_workouts
        existing.total_reps = overview.total_reps
        existing.total_workout_minutes = overview.total_workout_minutes
        existing.avg_calories_consumed = overview.avg_daily_calories
        existing.avg_protein_g = overview.avg_daily_protein_g
        existing.avg_water_ml = overview.avg_daily_water_ml
        existing.correlation_metrics = corr_dict
        existing.summary_text = summary_text
        existing.generation_source = source

    db.add(existing)
    db.commit()
    db.refresh(existing)
    return WeeklyReportResponse.model_validate(existing)


def list_weekly_reports(db: Session, user: User, limit: int = 12) -> list[WeeklyReportResponse]:
    rows = (
        db.query(WeeklyReport)
        .filter(WeeklyReport.user_id == user.id)
        .order_by(WeeklyReport.week_start_date.desc())
        .limit(limit)
        .all()
    )
    return [WeeklyReportResponse.model_validate(r) for r in rows]
