from datetime import date, datetime

from pydantic import BaseModel, ConfigDict, Field


class WaterLogCreate(BaseModel):
    amount_ml: int = Field(gt=0, le=5000)
    logged_at: datetime | None = None


class WaterLogResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    amount_ml: int
    logged_at: datetime


class WaterGoalUpdateRequest(BaseModel):
    daily_water_ml: int = Field(ge=500, le=8000)


class DailyWaterSummaryResponse(BaseModel):
    summary_date: date
    daily_water_goal_ml: int
    total_consumed_ml: int
    remaining_ml: int
    completion_percent: float
    entries: list[WaterLogResponse]


class WaterHistoryDay(BaseModel):
    log_date: date
    total_ml: int
    goal_ml: int


class DailyNutritionTrackingResponse(BaseModel):
    summary_date: date
    calorie_target: int
    calories_consumed: float
    remaining_calories: float
    exercise_calories_burned: float
    protein_target_g: int
    protein_consumed_g: float
    carbs_target_g: int
    carbs_consumed_g: float
    fat_target_g: int
    fat_consumed_g: float
    water_target_ml: int
    water_consumed_ml: int
    meal_breakdown: dict[str, float]
    energy_note: str


class NutritionRangePoint(BaseModel):
    log_date: date
    calorie_target: int
    calories_consumed: float
    exercise_calories_burned: float
    protein_g: float
    carbs_g: float
    fat_g: float
    water_ml: int
