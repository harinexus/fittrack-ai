from datetime import datetime
import re

from pydantic import BaseModel, ConfigDict, Field, field_validator

HH_MM_PATTERN = re.compile(r"^([01]\d|2[0-3]):[0-5]\d$")


def _validate_hhmm(value: str | None) -> str | None:
    if value is None:
        return None
    cleaned = value.strip()
    if not HH_MM_PATTERN.match(cleaned):
        raise ValueError("Time must be in 24-hour HH:MM format.")
    return cleaned


class NotificationPreferenceResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    meal_reminders_enabled: bool
    water_reminders_enabled: bool
    workout_reminders_enabled: bool
    missed_workout_alerts_enabled: bool
    daily_summary_enabled: bool
    weekly_summary_enabled: bool
    browser_notifications_enabled: bool
    water_interval_minutes: int
    breakfast_time: str
    lunch_time: str
    dinner_time: str
    workout_time: str
    quiet_hours_start: str
    quiet_hours_end: str
    timezone_offset_minutes: int
    has_push_subscription: bool = False


class NotificationPreferenceUpdate(BaseModel):
    meal_reminders_enabled: bool | None = None
    water_reminders_enabled: bool | None = None
    workout_reminders_enabled: bool | None = None
    missed_workout_alerts_enabled: bool | None = None
    daily_summary_enabled: bool | None = None
    weekly_summary_enabled: bool | None = None
    browser_notifications_enabled: bool | None = None
    water_interval_minutes: int | None = Field(default=None, ge=30, le=360)
    breakfast_time: str | None = None
    lunch_time: str | None = None
    dinner_time: str | None = None
    workout_time: str | None = None
    quiet_hours_start: str | None = None
    quiet_hours_end: str | None = None
    timezone_offset_minutes: int | None = Field(default=None, ge=-720, le=840)

    @field_validator(
        "breakfast_time",
        "lunch_time",
        "dinner_time",
        "workout_time",
        "quiet_hours_start",
        "quiet_hours_end",
    )
    @classmethod
    def check_time_format(cls, value: str | None) -> str | None:
        return _validate_hhmm(value)


class PushSubscriptionRequest(BaseModel):
    endpoint: str = Field(min_length=5, max_length=1000)
    keys: dict[str, str] = Field(default_factory=dict)


class NotificationResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    type: str
    title: str
    message: str
    channel: str
    dedupe_key: str
    is_read: bool
    scheduled_for: datetime
    delivered_at: datetime | None
    created_at: datetime


class NotificationEvaluateRequest(BaseModel):
    simulated_local_time: str | None = None

    @field_validator("simulated_local_time")
    @classmethod
    def check_sim_time(cls, value: str | None) -> str | None:
        return _validate_hhmm(value)


class NotificationListResponse(BaseModel):
    unread_count: int
    items: list[NotificationResponse]
