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
    String,
    Text,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.models.user import JSON_VARIANT, TimestampMixin


class Exercise(TimestampMixin, Base):
    """Expandable exercise catalog storing MET values and angle threshold specs."""

    __tablename__ = "exercises"

    id: Mapped[int] = mapped_column(Integer, Identity(always=False), primary_key=True)
    slug: Mapped[str] = mapped_column(String(50), unique=True, index=True, nullable=False)
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    category: Mapped[str] = mapped_column(String(50), nullable=False)
    met_value: Mapped[float] = mapped_column(Float, nullable=False)
    primary_muscles: Mapped[list[str]] = mapped_column(JSON_VARIANT, nullable=False, default=list)
    angle_thresholds: Mapped[dict] = mapped_column(JSON_VARIANT, nullable=False, default=dict)
    instructions: Mapped[str] = mapped_column(Text, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)

    sessions: Mapped[list["WorkoutSession"]] = relationship(back_populates="exercise")


class WorkoutSession(Base):
    """Tracked webcam or guided workout session persisted without video data."""

    __tablename__ = "workout_sessions"
    __table_args__ = (
        CheckConstraint("duration_seconds >= 0", name="duration_non_negative"),
        CheckConstraint("total_reps >= 0", name="reps_non_negative"),
        CheckConstraint("avg_form_score >= 0 AND avg_form_score <= 100", name="form_score_range"),
        CheckConstraint("estimated_calories >= 0", name="calories_non_negative"),
        Index("ix_workout_sessions_user_started", "user_id", "started_at"),
    )

    id: Mapped[int] = mapped_column(Integer, Identity(always=False), primary_key=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    exercise_id: Mapped[int] = mapped_column(
        ForeignKey("exercises.id", ondelete="RESTRICT"),
        nullable=False,
    )
    status: Mapped[str] = mapped_column(String(24), nullable=False, default="in_progress")
    started_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )
    ended_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    duration_seconds: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    total_reps: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    avg_form_score: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    estimated_calories: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)

    user = relationship("User", back_populates="workout_sessions")
    exercise: Mapped[Exercise] = relationship(back_populates="sessions")
    records: Mapped[list["ExerciseRecord"]] = relationship(
        back_populates="session",
        cascade="all, delete-orphan",
        order_by="asc(ExerciseRecord.rep_number)",
    )


class ExerciseRecord(Base):
    """Per-repetition joint-angle summary and posture feedback for a workout session."""

    __tablename__ = "exercise_records"
    __table_args__ = (
        CheckConstraint("rep_number >= 1", name="rep_number_positive"),
        CheckConstraint("form_score >= 0 AND form_score <= 100", name="rep_form_score_range"),
        Index("ix_exercise_records_session_rep", "session_id", "rep_number"),
    )

    id: Mapped[int] = mapped_column(Integer, Identity(always=False), primary_key=True)
    session_id: Mapped[int] = mapped_column(
        ForeignKey("workout_sessions.id", ondelete="CASCADE"),
        nullable=False,
    )
    rep_number: Mapped[int] = mapped_column(Integer, nullable=False)
    min_angle: Mapped[float] = mapped_column(Float, nullable=False)
    max_angle: Mapped[float] = mapped_column(Float, nullable=False)
    form_score: Mapped[float] = mapped_column(Float, nullable=False)
    feedback_code: Mapped[str] = mapped_column(String(64), nullable=False)
    feedback_message: Mapped[str] = mapped_column(String(255), nullable=False)
    recorded_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )

    session: Mapped[WorkoutSession] = relationship(back_populates="records")
