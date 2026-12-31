from datetime import date, datetime

from pydantic import BaseModel, ConfigDict


class DailyReportPoint(BaseModel):
    log_date: date
    calories_consumed: float
    calorie_target: int
    exercise_calories_burned: float
    workout_minutes: int
    workouts_count: int
    total_reps: int
    protein_g: float
    carbs_g: float
    fat_g: float
    water_ml: int


class CorrelationInsight(BaseModel):
    metric_pair: str
    correlation_r: float | None
    sample_days: int
    observation: str


class CorrelationAnalysisResponse(BaseModel):
    window_days: int
    logged_food_days: int
    workout_days: int
    water_days: int
    workout_consistency_percent: float
    protein_adherence_percent: float | None
    calorie_adherence_percent: float | None
    hydration_adherence_percent: float
    weight_change_kg: float | None
    weight_trend_slope_kg_per_checkin: float | None
    insights: list[CorrelationInsight]
    suggestions: list[str]
    causation_disclaimer: str


class ReportsOverviewResponse(BaseModel):
    window_days: int
    total_workouts: int
    total_reps: int
    total_workout_minutes: int
    avg_form_score: float | None
    avg_daily_calories: float
    avg_daily_protein_g: float
    avg_daily_water_ml: float
    daily_series: list[DailyReportPoint]
    correlation: CorrelationAnalysisResponse


class WeeklyReportResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    week_start_date: date
    week_end_date: date
    workouts_completed: int
    total_reps: int
    total_workout_minutes: int
    avg_calories_consumed: float
    avg_protein_g: float
    avg_water_ml: float
    correlation_metrics: dict
    summary_text: str
    generation_source: str
    updated_at: datetime
