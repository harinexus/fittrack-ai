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


class FoodItem(TimestampMixin, Base):
    """Canonical nutrition catalog covering Indian/South Indian and general foods."""

    __tablename__ = "food_items"
    __table_args__ = (
        CheckConstraint("serving_grams > 0", name="serving_grams_positive"),
        CheckConstraint("calories_per_serving >= 0", name="calories_non_negative"),
        CheckConstraint("protein_g >= 0", name="protein_non_negative"),
        CheckConstraint("carbs_g >= 0", name="carbs_non_negative"),
        CheckConstraint("fat_g >= 0", name="fat_non_negative"),
    )

    id: Mapped[int] = mapped_column(Integer, Identity(always=False), primary_key=True)
    name: Mapped[str] = mapped_column(String(140), index=True, nullable=False)
    regional_category: Mapped[str] = mapped_column(String(40), index=True, nullable=False)
    serving_unit: Mapped[str] = mapped_column(String(60), nullable=False)
    serving_grams: Mapped[float] = mapped_column(Float, nullable=False)
    calories_per_serving: Mapped[float] = mapped_column(Float, nullable=False)
    protein_g: Mapped[float] = mapped_column(Float, nullable=False)
    carbs_g: Mapped[float] = mapped_column(Float, nullable=False)
    fat_g: Mapped[float] = mapped_column(Float, nullable=False)
    fiber_g: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    dietary_tags: Mapped[list[str]] = mapped_column(JSON_VARIANT, nullable=False, default=list)
    allergen_flags: Mapped[list[str]] = mapped_column(JSON_VARIANT, nullable=False, default=list)
    source_type: Mapped[str] = mapped_column(String(24), nullable=False, default="estimate")
    source_note: Mapped[str] = mapped_column(
        String(255),
        nullable=False,
        default="Approximate nutritional value per standard serving.",
    )
    created_by_user_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )

    logs: Mapped[list["FoodLog"]] = relationship(back_populates="food_item")


class FoodLog(TimestampMixin, Base):
    """User meal diary entries categorized by Breakfast, Lunch, Dinner, or Snacks."""

    __tablename__ = "food_logs"
    __table_args__ = (
        CheckConstraint("serving_quantity > 0", name="serving_quantity_positive"),
        CheckConstraint("calories >= 0", name="log_calories_non_negative"),
        CheckConstraint("protein_g >= 0", name="log_protein_non_negative"),
        CheckConstraint("carbs_g >= 0", name="log_carbs_non_negative"),
        CheckConstraint("fat_g >= 0", name="log_fat_non_negative"),
        Index("ix_food_logs_user_logged", "user_id", "logged_at"),
    )

    id: Mapped[int] = mapped_column(Integer, Identity(always=False), primary_key=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    food_item_id: Mapped[int | None] = mapped_column(
        ForeignKey("food_items.id", ondelete="SET NULL"),
        nullable=True,
    )
    food_name: Mapped[str] = mapped_column(String(140), nullable=False)
    meal_category: Mapped[str] = mapped_column(String(24), nullable=False)
    serving_quantity: Mapped[float] = mapped_column(Float, nullable=False, default=1.0)
    serving_unit: Mapped[str] = mapped_column(String(60), nullable=False)
    calories: Mapped[float] = mapped_column(Float, nullable=False)
    protein_g: Mapped[float] = mapped_column(Float, nullable=False)
    carbs_g: Mapped[float] = mapped_column(Float, nullable=False)
    fat_g: Mapped[float] = mapped_column(Float, nullable=False)
    input_method: Mapped[str] = mapped_column(String(24), nullable=False, default="manual")
    is_estimate: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    logged_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )

    user = relationship("User", back_populates="food_logs")
    food_item: Mapped[FoodItem | None] = relationship(back_populates="logs")
