from datetime import datetime

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Identity,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.models.user import JSON_VARIANT, TimestampMixin


class NotificationPreference(TimestampMixin, Base):
    """Per-user reminder preferences, schedule windows, and push subscription."""

    __tablename__ = "notification_preferences"
    __table_args__ = (
        CheckConstraint(
            "water_interval_minutes >= 30 AND water_interval_minutes <= 360",
            name="water_interval_range",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, Identity(always=False), primary_key=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        unique=True,
        nullable=False,
    )
    meal_reminders_enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    water_reminders_enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    workout_reminders_enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    missed_workout_alerts_enabled: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=True,
    )
    daily_summary_enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    weekly_summary_enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    browser_notifications_enabled: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=False,
    )

    water_interval_minutes: Mapped[int] = mapped_column(Integer, nullable=False, default=120)
    breakfast_time: Mapped[str] = mapped_column(String(5), nullable=False, default="08:30")
    lunch_time: Mapped[str] = mapped_column(String(5), nullable=False, default="13:00")
    dinner_time: Mapped[str] = mapped_column(String(5), nullable=False, default="20:00")
    workout_time: Mapped[str] = mapped_column(String(5), nullable=False, default="18:00")
    quiet_hours_start: Mapped[str] = mapped_column(String(5), nullable=False, default="22:00")
    quiet_hours_end: Mapped[str] = mapped_column(String(5), nullable=False, default="07:00")
    timezone_offset_minutes: Mapped[int] = mapped_column(Integer, nullable=False, default=330)
    push_subscription: Mapped[dict | None] = mapped_column(JSON_VARIANT, nullable=True)

    user = relationship("User", back_populates="notification_preference")


class Notification(Base):
    """Persisted in-app and browser/push alerts with per-day/window deduplication."""

    __tablename__ = "notifications"
    __table_args__ = (
        UniqueConstraint("user_id", "dedupe_key", name="uq_notifications_user_dedupe"),
        Index("ix_notifications_user_created", "user_id", "created_at"),
    )

    id: Mapped[int] = mapped_column(Integer, Identity(always=False), primary_key=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    type: Mapped[str] = mapped_column(String(40), nullable=False)
    title: Mapped[str] = mapped_column(String(140), nullable=False)
    message: Mapped[str] = mapped_column(Text, nullable=False)
    channel: Mapped[str] = mapped_column(String(24), nullable=False, default="in_app")
    dedupe_key: Mapped[str] = mapped_column(String(120), nullable=False)
    is_read: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    scheduled_for: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )
    delivered_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )

    user = relationship("User", back_populates="notifications")
