from datetime import UTC, date, datetime, time, timedelta
from functools import lru_cache
import json
from pathlib import Path

from fastapi import HTTPException, status
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.models.food import FoodItem, FoodLog
from app.models.user import User
from app.schemas.food import (
    DailyFoodDiaryResponse,
    FoodItemCreate,
    FoodItemResponse,
    FoodLogCreate,
    FoodLogResponse,
    FoodLogUpdate,
    MealCategoryTotals,
)

SEED_FILE_PATH = Path(__file__).resolve().parent.parent / "data" / "seed_foods.json"


@lru_cache(maxsize=1)
def _load_seed_foods() -> tuple[dict, ...]:
    if not SEED_FILE_PATH.exists():
        return ()
    with SEED_FILE_PATH.open("r", encoding="utf-8") as fh:
        return tuple(json.load(fh))


def ensure_foods_seeded(db: Session) -> None:
    """Seed canonical Indian/South Indian and general nutrition items idempotently."""
    seed_items = _load_seed_foods()
    if not seed_items:
        return

    existing_count = (
        db.query(FoodItem.id)
        .filter(FoodItem.created_by_user_id.is_(None))
        .count()
    )
    if existing_count >= len(seed_items):
        return

    existing_names = {
        row[0].lower()
        for row in db.query(FoodItem.name)
        .filter(FoodItem.created_by_user_id.is_(None))
        .all()
    }

    added = False
    for item in seed_items:
        if item["name"].lower() not in existing_names:
            db.add(FoodItem(**item, created_by_user_id=None))
            added = True

    if added:
        db.commit()


def _to_food_item_response(item: FoodItem) -> FoodItemResponse:
    return FoodItemResponse(
        id=item.id,
        name=item.name,
        regional_category=item.regional_category,
        serving_unit=item.serving_unit,
        serving_grams=item.serving_grams,
        calories_per_serving=item.calories_per_serving,
        protein_g=item.protein_g,
        carbs_g=item.carbs_g,
        fat_g=item.fat_g,
        fiber_g=item.fiber_g,
        dietary_tags=item.dietary_tags,
        allergen_flags=item.allergen_flags,
        source_type=item.source_type,
        source_note=item.source_note,
        is_custom=item.created_by_user_id is not None,
    )


def search_food_items(
    db: Session,
    user: User,
    *,
    q: str = "",
    category: str | None = None,
    dietary_preference: str | None = None,
    exclude_allergens: list[str] | None = None,
    limit: int = 60,
) -> list[FoodItemResponse]:
    """Search global and user-created foods with optional dietary/allergen filters."""
    ensure_foods_seeded(db)

    query = db.query(FoodItem).filter(
        or_(
            FoodItem.created_by_user_id.is_(None),
            FoodItem.created_by_user_id == user.id,
        )
    )
    if q.strip():
        pattern = f"%{q.strip()}%"
        query = query.filter(FoodItem.name.ilike(pattern))
    if category and category != "all":
        query = query.filter(FoodItem.regional_category == category)

    candidates = query.order_by(FoodItem.name.asc()).all()
    blocked_allergens = {a.strip().lower() for a in (exclude_allergens or []) if a.strip()}

    filtered: list[FoodItemResponse] = []
    for item in candidates:
        if dietary_preference and dietary_preference not in item.dietary_tags:
            continue
        item_allergens = {flag.lower() for flag in item.allergen_flags}
        if blocked_allergens and (item_allergens & blocked_allergens):
            continue
        filtered.append(_to_food_item_response(item))
        if len(filtered) >= limit:
            break

    return filtered


def create_custom_food_item(
    db: Session,
    user: User,
    payload: FoodItemCreate,
) -> FoodItemResponse:
    """Create a user-specific custom food entry in the searchable catalog."""
    item = FoodItem(
        name=payload.name.strip(),
        regional_category=payload.regional_category.strip().lower(),
        serving_unit=payload.serving_unit.strip(),
        serving_grams=payload.serving_grams,
        calories_per_serving=payload.calories_per_serving,
        protein_g=payload.protein_g,
        carbs_g=payload.carbs_g,
        fat_g=payload.fat_g,
        fiber_g=payload.fiber_g,
        dietary_tags=[t.strip().lower() for t in payload.dietary_tags if t.strip()],
        allergen_flags=[a.strip().lower() for a in payload.allergen_flags if a.strip()],
        source_type="estimate",
        source_note=payload.source_note,
        created_by_user_id=user.id,
    )
    db.add(item)
    db.commit()
    db.refresh(item)
    return _to_food_item_response(item)


def create_food_log(db: Session, user: User, payload: FoodLogCreate) -> FoodLogResponse:
    """Create a food diary entry, scaling nutrition deterministically from catalog if linked."""
    ensure_foods_seeded(db)
    qty = payload.serving_quantity

    if payload.food_item_id is not None:
        food_item = (
            db.query(FoodItem)
            .filter(
                FoodItem.id == payload.food_item_id,
                or_(
                    FoodItem.created_by_user_id.is_(None),
                    FoodItem.created_by_user_id == user.id,
                ),
            )
            .first()
        )
        if food_item is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Referenced food item not found.",
            )
        food_name = payload.food_name.strip() if payload.food_name else food_item.name
        serving_unit = payload.serving_unit or food_item.serving_unit
        calories = round(food_item.calories_per_serving * qty, 1)
        protein_g = round(food_item.protein_g * qty, 1)
        carbs_g = round(food_item.carbs_g * qty, 1)
        fat_g = round(food_item.fat_g * qty, 1)
        is_estimate = food_item.source_type != "reference" or payload.is_estimate
    else:
        food_name = (payload.food_name or "").strip()
        serving_unit = (payload.serving_unit or "serving").strip()
        calories = round(payload.calories or 0.0, 1)
        protein_g = round(payload.protein_g or 0.0, 1)
        carbs_g = round(payload.carbs_g or 0.0, 1)
        fat_g = round(payload.fat_g or 0.0, 1)
        is_estimate = payload.is_estimate

    log_entry = FoodLog(
        user_id=user.id,
        food_item_id=payload.food_item_id,
        food_name=food_name,
        meal_category=payload.meal_category,
        serving_quantity=qty,
        serving_unit=serving_unit,
        calories=calories,
        protein_g=protein_g,
        carbs_g=carbs_g,
        fat_g=fat_g,
        input_method=payload.input_method,
        is_estimate=is_estimate,
        notes=payload.notes,
        logged_at=payload.logged_at or datetime.now(UTC),
    )
    db.add(log_entry)
    db.commit()
    db.refresh(log_entry)
    return FoodLogResponse.model_validate(log_entry)


def get_daily_food_diary(
    db: Session,
    user: User,
    target_date: date | None = None,
) -> DailyFoodDiaryResponse:
    """Return all food logs and macro totals for a given calendar date (UTC)."""
    day = target_date or datetime.now(UTC).date()
    day_start = datetime.combine(day, time.min, tzinfo=UTC)
    day_end = day_start + timedelta(days=1)

    entries = (
        db.query(FoodLog)
        .filter(
            FoodLog.user_id == user.id,
            FoodLog.logged_at >= day_start,
            FoodLog.logged_at < day_end,
        )
        .order_by(FoodLog.logged_at.desc())
        .all()
    )

    meal_totals = {"breakfast": 0.0, "lunch": 0.0, "dinner": 0.0, "snacks": 0.0}
    for entry in entries:
        if entry.meal_category in meal_totals:
            meal_totals[entry.meal_category] = round(
                meal_totals[entry.meal_category] + entry.calories,
                1,
            )

    return DailyFoodDiaryResponse(
        summary_date=day,
        total_calories=round(sum(e.calories for e in entries), 1),
        total_protein_g=round(sum(e.protein_g for e in entries), 1),
        total_carbs_g=round(sum(e.carbs_g for e in entries), 1),
        total_fat_g=round(sum(e.fat_g for e in entries), 1),
        meal_calories=MealCategoryTotals(**meal_totals),
        entries=[FoodLogResponse.model_validate(e) for e in entries],
    )


def update_food_log(
    db: Session,
    user: User,
    log_id: int,
    payload: FoodLogUpdate,
) -> FoodLogResponse:
    """Update a food diary entry, rescaling from catalog when serving quantity changes."""
    entry = (
        db.query(FoodLog)
        .filter(FoodLog.id == log_id, FoodLog.user_id == user.id)
        .first()
    )
    if entry is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Food log entry not found.",
        )

    updates = payload.model_dump(exclude_unset=True)
    manual_macro_override = any(
        k in updates for k in ("calories", "protein_g", "carbs_g", "fat_g")
    )

    if "meal_category" in updates:
        entry.meal_category = updates["meal_category"]
    if "food_name" in updates:
        entry.food_name = updates["food_name"].strip()
    if "serving_unit" in updates:
        entry.serving_unit = updates["serving_unit"].strip()
    if "notes" in updates:
        entry.notes = updates["notes"]

    if "serving_quantity" in updates:
        new_qty = updates["serving_quantity"]
        if entry.food_item_id and not manual_macro_override:
            food_item = db.query(FoodItem).filter(FoodItem.id == entry.food_item_id).first()
            if food_item is not None:
                entry.calories = round(food_item.calories_per_serving * new_qty, 1)
                entry.protein_g = round(food_item.protein_g * new_qty, 1)
                entry.carbs_g = round(food_item.carbs_g * new_qty, 1)
                entry.fat_g = round(food_item.fat_g * new_qty, 1)
        elif not manual_macro_override and entry.serving_quantity > 0:
            ratio = new_qty / entry.serving_quantity
            entry.calories = round(entry.calories * ratio, 1)
            entry.protein_g = round(entry.protein_g * ratio, 1)
            entry.carbs_g = round(entry.carbs_g * ratio, 1)
            entry.fat_g = round(entry.fat_g * ratio, 1)
        entry.serving_quantity = new_qty

    for macro_field in ("calories", "protein_g", "carbs_g", "fat_g"):
        if macro_field in updates:
            setattr(entry, macro_field, round(updates[macro_field], 1))

    db.add(entry)
    db.commit()
    db.refresh(entry)
    return FoodLogResponse.model_validate(entry)


def delete_food_log(db: Session, user: User, log_id: int) -> None:
    """Delete a user's food diary entry."""
    entry = (
        db.query(FoodLog)
        .filter(FoodLog.id == log_id, FoodLog.user_id == user.id)
        .first()
    )
    if entry is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Food log entry not found.",
        )
    db.delete(entry)
    db.commit()
