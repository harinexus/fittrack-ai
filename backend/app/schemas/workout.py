from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

SessionStatus = Literal["in_progress", "paused", "completed", "cancelled"]


class ExerciseResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    slug: str
    name: str
    category: str
    met_value: float
    primary_muscles: list[str]
    angle_thresholds: dict
    instructions: str


class ExerciseRecordCreate(BaseModel):
    rep_number: int = Field(ge=1)
    min_angle: float = Field(ge=0.0, le=180.0)
    max_angle: float = Field(ge=0.0, le=180.0)
    form_score: float = Field(ge=0.0, le=100.0)
    feedback_code: str = Field(min_length=1, max_length=64)
    feedback_message: str = Field(min_length=1, max_length=255)


class ExerciseRecordResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    rep_number: int
    min_angle: float
    max_angle: float
    form_score: float
    feedback_code: str
    feedback_message: str
    recorded_at: datetime


class WorkoutSessionCreate(BaseModel):
    exercise_slug: str = Field(min_length=2, max_length=50)
    notes: str | None = Field(default=None, max_length=500)


class WorkoutSessionUpdate(BaseModel):
    status: SessionStatus
    duration_seconds: int = Field(ge=0, le=36000)
    total_reps: int = Field(ge=0, le=5000)
    avg_form_score: float = Field(ge=0.0, le=100.0)
    notes: str | None = Field(default=None, max_length=500)
    records: list[ExerciseRecordCreate] = Field(default_factory=list)


class WorkoutSessionResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    user_id: int
    exercise_id: int
    exercise_slug: str
    exercise_name: str
    status: str
    started_at: datetime
    ended_at: datetime | None
    duration_seconds: int
    total_reps: int
    avg_form_score: float
    estimated_calories: float
    notes: str | None
    calorie_note: str


class WorkoutSessionDetailResponse(WorkoutSessionResponse):
    records: list[ExerciseRecordResponse] = Field(default_factory=list)
