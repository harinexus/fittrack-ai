from datetime import date, datetime

from pydantic import BaseModel

from app.schemas.auth import UserGoalResponse, UserProfileResponse
from app.schemas.profile import WeightLogResponse


class BmiSummary(BaseModel):
    bmi: float | None
    category: str | None


class DailyNutritionSnapshot(BaseModel):
    summary_date: date
    calorie_target: int
    calories_consumed: float
    exercise_calories_burned: float
    remaining_calories: float
    protein_target_g: int
    protein_consumed_g: float
    carbs_target_g: int
    carbs_consumed_g: float
    fat_target_g: int
    fat_consumed_g: float
    water_target_ml: int
    water_consumed_ml: int


class WeeklyActivitySnapshot(BaseModel):
    target_workouts_per_week: int
    workouts_completed: int
    total_reps: int
    total_workout_minutes: int


class ModuleAvailability(BaseModel):
    auth_and_profile: bool = True
    dashboard: bool = True
    workout_tracker: bool = False
    food_diary: bool = False
    diet_planner: bool = False
    calorie_and_water_tracker: bool = False
    notifications: bool = False
    food_recognition: bool = False
    ai_assistant_and_reports: bool = False


class DashboardSummaryResponse(BaseModel):
    generated_at: datetime
    user_email: str
    profile: UserProfileResponse
    active_goal: UserGoalResponse | None
    bmi_summary: BmiSummary
    daily_nutrition: DailyNutritionSnapshot
    weekly_activity: WeeklyActivitySnapshot
    weight_history: list[WeightLogResponse]
    recent_workouts: list[dict]
    recent_food_logs: list[dict]
    modules: ModuleAvailability
    disclaimer: str
