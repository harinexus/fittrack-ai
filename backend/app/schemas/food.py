from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

MealCategory = Literal["breakfast", "lunch", "dinner", "snacks"]
InputMethod = Literal["manual", "image_assisted", "diet_plan"]


class FoodItemResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    regional_category: str
    serving_unit: str
    serving_grams: float
    calories_per_serving: float
    protein_g: float
    carbs_g: float
    fat_g: float
    fiber_g: float
    dietary_tags: list[str]
    allergen_flags: list[str]
    source_type: str
    source_note: str
    is_custom: bool = False


class FoodItemCreate(BaseModel):
    name: str = Field(min_length=2, max_length=140)
    regional_category: str = Field(default="custom", min_length=2, max_length=40)
    serving_unit: str = Field(min_length=1, max_length=60)
    serving_grams: float = Field(gt=0, le=5000)
    calories_per_serving: float = Field(ge=0, le=5000)
    protein_g: float = Field(ge=0, le=500)
    carbs_g: float = Field(ge=0, le=500)
    fat_g: float = Field(ge=0, le=500)
    fiber_g: float = Field(default=0.0, ge=0, le=200)
    dietary_tags: list[str] = Field(default_factory=lambda: ["vegetarian"])
    allergen_flags: list[str] = Field(default_factory=list)
    source_note: str = Field(
        default="User-added nutritional estimate.",
        max_length=255,
    )


class FoodLogCreate(BaseModel):
    food_item_id: int | None = None
    food_name: str | None = Field(default=None, min_length=1, max_length=140)
    meal_category: MealCategory
    serving_quantity: float = Field(default=1.0, gt=0, le=50)
    serving_unit: str | None = Field(default=None, max_length=60)
    calories: float | None = Field(default=None, ge=0, le=10000)
    protein_g: float | None = Field(default=None, ge=0, le=1000)
    carbs_g: float | None = Field(default=None, ge=0, le=1000)
    fat_g: float | None = Field(default=None, ge=0, le=1000)
    input_method: InputMethod = "manual"
    is_estimate: bool = True
    notes: str | None = Field(default=None, max_length=400)
    logged_at: datetime | None = None

    @model_validator(mode="after")
    def validate_source_fields(self) -> "FoodLogCreate":
        if self.food_item_id is None:
            if not self.food_name or self.calories is None:
                raise ValueError(
                    "Provide either food_item_id or custom food_name and calories."
                )
        return self


class FoodLogUpdate(BaseModel):
    meal_category: MealCategory | None = None
    serving_quantity: float | None = Field(default=None, gt=0, le=50)
    food_name: str | None = Field(default=None, min_length=1, max_length=140)
    serving_unit: str | None = Field(default=None, max_length=60)
    calories: float | None = Field(default=None, ge=0, le=10000)
    protein_g: float | None = Field(default=None, ge=0, le=1000)
    carbs_g: float | None = Field(default=None, ge=0, le=1000)
    fat_g: float | None = Field(default=None, ge=0, le=1000)
    notes: str | None = Field(default=None, max_length=400)


class FoodLogResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    food_item_id: int | None
    food_name: str
    meal_category: str
    serving_quantity: float
    serving_unit: str
    calories: float
    protein_g: float
    carbs_g: float
    fat_g: float
    input_method: str
    is_estimate: bool
    notes: str | None
    logged_at: datetime


class MealCategoryTotals(BaseModel):
    breakfast: float = 0.0
    lunch: float = 0.0
    dinner: float = 0.0
    snacks: float = 0.0


class DailyFoodDiaryResponse(BaseModel):
    summary_date: date
    total_calories: float
    total_protein_g: float
    total_carbs_g: float
    total_fat_g: float
    meal_calories: MealCategoryTotals
    entries: list[FoodLogResponse]
