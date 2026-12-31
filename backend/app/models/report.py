from datetime import date

from sqlalchemy import (
    Date,
    Float,
    ForeignKey,
    Identity,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.models.user import JSON_VARIANT, TimestampMixin


class WeeklyReport(TimestampMixin, Base):
    """Persisted weekly fitness/nutrition summary and correlation snapshot."""

    __tablename__ = "weekly_reports"
    __table_args__ = (
        UniqueConstraint("user_id", "week_start_date", name="uq_weekly_reports_user_week"),
        Index("ix_weekly_reports_user_week", "user_id", "week_start_date"),
    )

    id: Mapped[int] = mapped_column(Integer, Identity(always=False), primary_key=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    week_start_date: Mapped[date] = mapped_column(Date, nullable=False)
    week_end_date: Mapped[date] = mapped_column(Date, nullable=False)
    workouts_completed: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    total_reps: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    total_workout_minutes: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    avg_calories_consumed: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    avg_protein_g: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    avg_water_ml: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    correlation_metrics: Mapped[dict] = mapped_column(
        JSON_VARIANT,
        nullable=False,
        default=dict,
    )
    summary_text: Mapped[str] = mapped_column(Text, nullable=False)
    generation_source: Mapped[str] = mapped_column(
        String(32),
        nullable=False,
        default="deterministic_fallback",
    )

    user = relationship("User", back_populates="weekly_reports")
