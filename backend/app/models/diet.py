from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Float,
    ForeignKey,
    Identity,
    Index,
    Integer,
    String,
    Text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.models.user import JSON_VARIANT, TimestampMixin


class DietPlan(TimestampMixin, Base):
    """Personalized meal plan validated against user dietary rules and food catalog."""

    __tablename__ = "diet_plans"
    __table_args__ = (
        CheckConstraint(
            "daily_calorie_target >= 1200 AND daily_calorie_target <= 6000",
            name="diet_plan_calorie_range",
        ),
        Index("ix_diet_plans_user_created", "user_id", "created_at"),
    )

    id: Mapped[int] = mapped_column(Integer, Identity(always=False), primary_key=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    title: Mapped[str] = mapped_column(String(140), nullable=False)
    goal_type: Mapped[str] = mapped_column(String(32), nullable=False)
    regional_preference: Mapped[str] = mapped_column(
        String(40),
        nullable=False,
        default="balanced_indian",
    )
    daily_calorie_target: Mapped[int] = mapped_column(Integer, nullable=False)
    dietary_preference: Mapped[str] = mapped_column(String(32), nullable=False)
    allergies_snapshot: Mapped[list[str]] = mapped_column(
        JSON_VARIANT,
        nullable=False,
        default=list,
    )
    generation_source: Mapped[str] = mapped_column(
        String(32),
        nullable=False,
        default="deterministic_fallback",
    )
    rationale: Mapped[str | None] = mapped_column(Text, nullable=True)
    is_saved: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)

    user = relationship("User", back_populates="diet_plans")
    meals: Mapped[list["DietPlanMeal"]] = relationship(
        back_populates="diet_plan",
        cascade="all, delete-orphan",
        order_by="asc(DietPlanMeal.id)",
    )


class DietPlanMeal(Base):
    """Single verified food suggestion inside a DietPlan meal slot."""

    __tablename__ = "diet_plan_meals"
    __table_args__ = (
        CheckConstraint("serving_quantity > 0", name="diet_meal_qty_positive"),
        CheckConstraint("calories >= 0", name="diet_meal_cal_non_negative"),
    )

    id: Mapped[int] = mapped_column(Integer, Identity(always=False), primary_key=True)
    diet_plan_id: Mapped[int] = mapped_column(
        ForeignKey("diet_plans.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    meal_category: Mapped[str] = mapped_column(String(24), nullable=False)
    food_item_id: Mapped[int] = mapped_column(
        ForeignKey("food_items.id", ondelete="RESTRICT"),
        nullable=False,
    )
    food_name: Mapped[str] = mapped_column(String(140), nullable=False)
    serving_quantity: Mapped[float] = mapped_column(Float, nullable=False)
    serving_unit: Mapped[str] = mapped_column(String(60), nullable=False)
    calories: Mapped[float] = mapped_column(Float, nullable=False)
    protein_g: Mapped[float] = mapped_column(Float, nullable=False)
    carbs_g: Mapped[float] = mapped_column(Float, nullable=False)
    fat_g: Mapped[float] = mapped_column(Float, nullable=False)
    is_estimate: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)

    diet_plan: Mapped[DietPlan] = relationship(back_populates="meals")
    food_item = relationship("FoodItem")
