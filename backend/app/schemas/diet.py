from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

RegionalFocus = Literal["south_indian", "north_indian", "balanced_indian"]


class DietPlanGenerateRequest(BaseModel):
    regional_preference: RegionalFocus = "balanced_indian"
    available_foods_note: str | None = Field(default=None, max_length=250)
    save_immediately: bool = False


class DietPlanMealResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    meal_category: str
    food_item_id: int
    food_name: str
    serving_quantity: float
    serving_unit: str
    calories: float
    protein_g: float
    carbs_g: float
    fat_g: float
    is_estimate: bool


class DietPlanResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    title: str
    goal_type: str
    regional_preference: str
    daily_calorie_target: int
    dietary_preference: str
    allergies_snapshot: list[str]
    generation_source: str
    rationale: str | None
    is_saved: bool
    total_calories: float
    total_protein_g: float
    total_carbs_g: float
    total_fat_g: float
    disclaimer: str
    created_at: datetime
    meals: list[DietPlanMealResponse]


class DietMealReplaceRequest(BaseModel):
    preferred_food_item_id: int | None = None
    reason: str | None = Field(default=None, max_length=200)
