from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.schemas.auth import (
    ActivityLevel,
    DietaryPreference,
    GenderOption,
    GoalType,
    UserGoalResponse,
    UserProfileResponse,
    normalize_allergies,
)


class UserProfileUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=120)
    age: int | None = Field(default=None, ge=13, le=120)
    gender: GenderOption | None = None
    height_cm: float | None = Field(default=None, ge=80, le=260)
    weight_kg: float | None = Field(default=None, ge=25, le=350)
    activity_level: ActivityLevel | None = None
    dietary_preference: DietaryPreference | None = None
    allergies: list[str] | None = None
    preferred_language: str | None = Field(default=None, min_length=2, max_length=16)

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("Name must contain at least 2 characters.")
        return cleaned

    @field_validator("allergies")
    @classmethod
    def validate_allergies(cls, value: list[str] | None) -> list[str] | None:
        if value is None:
            return None
        return normalize_allergies(value)


class UserGoalUpdate(BaseModel):
    goal_type: GoalType
    daily_calorie_target: int = Field(ge=1200, le=6000)
    daily_protein_g: int = Field(ge=30, le=400)
    daily_carbs_g: int = Field(ge=30, le=800)
    daily_fat_g: int = Field(ge=20, le=250)
    daily_water_ml: int = Field(default=2500, ge=500, le=8000)
    target_workouts_per_week: int = Field(default=4, ge=1, le=14)


class GoalCalculateRequest(BaseModel):
    goal_type: GoalType
    target_workouts_per_week: int = Field(default=4, ge=1, le=14)
    apply_immediately: bool = False


class SuggestedTargetsResponse(BaseModel):
    goal_type: GoalType
    daily_calorie_target: int
    daily_protein_g: int
    daily_carbs_g: int
    daily_fat_g: int
    daily_water_ml: int
    target_workouts_per_week: int
    used_defaults: bool
    note: str
    applied_goal: UserGoalResponse | None = None


class WeightLogCreate(BaseModel):
    weight_kg: float = Field(ge=25, le=350)


class WeightLogResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    weight_kg: float
    recorded_at: datetime


class ProfileBundleResponse(BaseModel):
    profile: UserProfileResponse
    active_goal: UserGoalResponse | None
