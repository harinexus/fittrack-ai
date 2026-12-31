from datetime import datetime

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    Float,
    ForeignKey,
    Identity,
    Index,
    Integer,
    JSON,
    String,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base

JSON_VARIANT = JSON().with_variant(JSONB(), "postgresql")


class TimestampMixin:
    """Reusable created_at and updated_at timestamp columns."""

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        onupdate=func.now(),
    )


class User(TimestampMixin, Base):
    """Registered user account credentials and status."""

    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, Identity(always=False), primary_key=True)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True, nullable=False)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)

    profile: Mapped["UserProfile | None"] = relationship(
        back_populates="user",
        uselist=False,
        cascade="all, delete-orphan",
    )
    goals: Mapped[list["UserGoal"]] = relationship(
        back_populates="user",
        cascade="all, delete-orphan",
        order_by="desc(UserGoal.created_at)",
    )
    weight_logs: Mapped[list["WeightLog"]] = relationship(
        back_populates="user",
        cascade="all, delete-orphan",
        order_by="desc(WeightLog.recorded_at)",
    )
    workout_sessions: Mapped[list["WorkoutSession"]] = relationship(
        back_populates="user",
        cascade="all, delete-orphan",
        order_by="desc(WorkoutSession.started_at)",
    )
    food_logs: Mapped[list["FoodLog"]] = relationship(
        back_populates="user",
        cascade="all, delete-orphan",
        order_by="desc(FoodLog.logged_at)",
    )
    diet_plans: Mapped[list["DietPlan"]] = relationship(
        back_populates="user",
        cascade="all, delete-orphan",
        order_by="desc(DietPlan.created_at)",
    )
    water_logs: Mapped[list["WaterLog"]] = relationship(
        back_populates="user",
        cascade="all, delete-orphan",
        order_by="desc(WaterLog.logged_at)",
    )
    calorie_logs: Mapped[list["CalorieLog"]] = relationship(
        back_populates="user",
        cascade="all, delete-orphan",
        order_by="desc(CalorieLog.log_date)",
    )
    notification_preference: Mapped["NotificationPreference | None"] = relationship(
        back_populates="user",
        uselist=False,
        cascade="all, delete-orphan",
    )
    notifications: Mapped[list["Notification"]] = relationship(
        back_populates="user",
        cascade="all, delete-orphan",
        order_by="desc(Notification.created_at)",
    )
    weekly_reports: Mapped[list["WeeklyReport"]] = relationship(
        back_populates="user",
        cascade="all, delete-orphan",
        order_by="desc(WeeklyReport.week_start_date)",
    )


class UserProfile(TimestampMixin, Base):
    """Personal metrics, dietary constraints, and coaching preferences."""

    __tablename__ = "user_profiles"
    __table_args__ = (
        CheckConstraint("age IS NULL OR (age >= 13 AND age <= 120)", name="age_range"),
        CheckConstraint(
            "height_cm IS NULL OR (height_cm >= 80 AND height_cm <= 260)",
            name="height_range",
        ),
        CheckConstraint(
            "weight_kg IS NULL OR (weight_kg >= 25 AND weight_kg <= 350)",
            name="weight_range",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, Identity(always=False), primary_key=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        unique=True,
        nullable=False,
    )
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    age: Mapped[int | None] = mapped_column(Integer, nullable=True)
    gender: Mapped[str | None] = mapped_column(String(32), nullable=True)
    height_cm: Mapped[float | None] = mapped_column(Float, nullable=True)
    weight_kg: Mapped[float | None] = mapped_column(Float, nullable=True)
    activity_level: Mapped[str] = mapped_column(String(32), nullable=False, default="moderate")
    dietary_preference: Mapped[str] = mapped_column(
        String(32),
        nullable=False,
        default="vegetarian",
    )
    allergies: Mapped[list[str]] = mapped_column(JSON_VARIANT, nullable=False, default=list)
    preferred_language: Mapped[str] = mapped_column(String(16), nullable=False, default="en-IN")

    user: Mapped[User] = relationship(back_populates="profile")


class UserGoal(TimestampMixin, Base):
    """Active and historical fitness, nutrition, and hydration targets."""

    __tablename__ = "user_goals"
    __table_args__ = (
        CheckConstraint(
            "daily_calorie_target >= 1200 AND daily_calorie_target <= 6000",
            name="calorie_target_safe_range",
        ),
        CheckConstraint(
            "daily_water_ml >= 500 AND daily_water_ml <= 8000",
            name="water_target_range",
        ),
        Index(
            "uq_user_goals_active_per_user",
            "user_id",
            unique=True,
            postgresql_where=text("is_active = true"),
        ),
    )

    id: Mapped[int] = mapped_column(Integer, Identity(always=False), primary_key=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    goal_type: Mapped[str] = mapped_column(String(32), nullable=False, default="general_fitness")
    daily_calorie_target: Mapped[int] = mapped_column(Integer, nullable=False)
    daily_protein_g: Mapped[int] = mapped_column(Integer, nullable=False)
    daily_carbs_g: Mapped[int] = mapped_column(Integer, nullable=False)
    daily_fat_g: Mapped[int] = mapped_column(Integer, nullable=False)
    daily_water_ml: Mapped[int] = mapped_column(Integer, nullable=False, default=2500)
    target_workouts_per_week: Mapped[int] = mapped_column(Integer, nullable=False, default=4)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)

    user: Mapped[User] = relationship(back_populates="goals")


class WeightLog(Base):
    """Historical body weight check-ins for progress and correlation tracking."""

    __tablename__ = "weight_logs"
    __table_args__ = (
        CheckConstraint("weight_kg >= 25 AND weight_kg <= 350", name="weight_log_range"),
        Index("ix_weight_logs_user_recorded", "user_id", "recorded_at"),
    )

    id: Mapped[int] = mapped_column(Integer, Identity(always=False), primary_key=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    weight_kg: Mapped[float] = mapped_column(Float, nullable=False)
    recorded_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )

    user: Mapped[User] = relationship(back_populates="weight_logs")
