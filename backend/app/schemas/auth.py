from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

ActivityLevel = Literal["sedentary", "light", "moderate", "active", "very_active"]
DietaryPreference = Literal["vegetarian", "eggetarian", "non_vegetarian", "vegan"]
GoalType = Literal["weight_loss", "muscle_gain", "weight_maintenance", "general_fitness"]
GenderOption = Literal["male", "female", "other", "prefer_not_to_say"]


def normalize_allergies(values: list[str] | None) -> list[str]:
    """Strip whitespace, lowercase, and deduplicate allergy tags."""
    if not values:
        return []
    cleaned: list[str] = []
    seen: set[str] = set()
    for item in values:
        normalized = item.strip().lower()
        if normalized and normalized not in seen:
            seen.add(normalized)
            cleaned.append(normalized)
    return cleaned


class UserProfileResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    age: int | None
    gender: str | None
    height_cm: float | None
    weight_kg: float | None
    activity_level: str
    dietary_preference: str
    allergies: list[str]
    preferred_language: str
    updated_at: datetime


class UserGoalResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    goal_type: str
    daily_calorie_target: int
    daily_protein_g: int
    daily_carbs_g: int
    daily_fat_g: int
    daily_water_ml: int
    target_workouts_per_week: int
    is_active: bool
    created_at: datetime


class UserAccountResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    email: EmailStr
    is_active: bool
    created_at: datetime
    profile: UserProfileResponse | None = None
    active_goal: UserGoalResponse | None = None


class UserRegisterRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    name: str = Field(min_length=2, max_length=120)
    age: int | None = Field(default=None, ge=13, le=120)
    gender: GenderOption | None = None
    height_cm: float | None = Field(default=None, ge=80, le=260)
    weight_kg: float | None = Field(default=None, ge=25, le=350)
    fitness_goal: GoalType = "general_fitness"
    activity_level: ActivityLevel = "moderate"
    dietary_preference: DietaryPreference = "vegetarian"
    allergies: list[str] = Field(default_factory=list)
    preferred_language: str = Field(default="en-IN", min_length=2, max_length=16)

    @field_validator("password")
    @classmethod
    def validate_password(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Password cannot be blank.")
        return value

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("Name must contain at least 2 characters.")
        return cleaned

    @field_validator("allergies")
    @classmethod
    def validate_allergies(cls, value: list[str]) -> list[str]:
        return normalize_allergies(value)


class UserLoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserAccountResponse


class PasswordUpdateRequest(BaseModel):
    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=8, max_length=128)

    @field_validator("new_password")
    @classmethod
    def validate_new_password(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("New password cannot be blank.")
        return value
