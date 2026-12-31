from datetime import date, datetime

from sqlalchemy import (
    CheckConstraint,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Identity,
    Index,
    Integer,
    UniqueConstraint,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.models.user import TimestampMixin


class WaterLog(Base):
    """Timestamped water intake entries in milliliters."""

    __tablename__ = "water_logs"
    __table_args__ = (
        CheckConstraint("amount_ml > 0 AND amount_ml <= 5000", name="water_amount_range"),
        Index("ix_water_logs_user_logged", "user_id", "logged_at"),
    )

    id: Mapped[int] = mapped_column(Integer, Identity(always=False), primary_key=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    amount_ml: Mapped[int] = mapped_column(Integer, nullable=False)
    logged_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )

    user = relationship("User", back_populates="water_logs")


class CalorieLog(TimestampMixin, Base):
    """Daily rollup tracking intake vs separate exercise expenditure and hydration."""

    __tablename__ = "calorie_logs"
    __table_args__ = (
        UniqueConstraint("user_id", "log_date", name="uq_calorie_logs_user_date"),
        CheckConstraint("calories_consumed >= 0", name="cal_log_consumed_non_neg"),
        CheckConstraint("exercise_calories_burned >= 0", name="cal_log_burned_non_neg"),
        Index("ix_calorie_logs_user_date", "user_id", "log_date"),
    )

    id: Mapped[int] = mapped_column(Integer, Identity(always=False), primary_key=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    log_date: Mapped[date] = mapped_column(Date, nullable=False)
    calorie_target: Mapped[int] = mapped_column(Integer, nullable=False)
    calories_consumed: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    exercise_calories_burned: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    protein_g: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    carbs_g: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    fat_g: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    water_ml: Mapped[int] = mapped_column(Integer, nullable=False, default=0)

    user = relationship("User", back_populates="calorie_logs")
