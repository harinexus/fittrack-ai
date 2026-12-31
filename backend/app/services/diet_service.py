from fastapi import HTTPException, status
from sqlalchemy import or_
from sqlalchemy.orm import Session, joinedload

from app.core.rate_limit import ai_rate_limiter
from app.models.diet import DietPlan, DietPlanMeal
from app.models.food import FoodItem
from app.models.user import User
from app.schemas.diet import (
    DietMealReplaceRequest,
    DietPlanGenerateRequest,
    DietPlanMealResponse,
    DietPlanResponse,
)
from app.services import gemini_service
from app.services.auth_service import get_active_goal
from app.services.food_service import ensure_foods_seeded
from app.services.profile_service import _require_profile

MEAL_SLOTS = ("breakfast", "lunch", "dinner", "snacks")
SAFE_CALORIE_FLOOR = 1200

DEFAULT_SLOT_PREFERENCES: dict[str, dict[str, list[str]]] = {
    "south_indian": {
        "breakfast": ["Idli", "Plain Dosa", "Appam", "Upma (Rava)", "Ven Pongal", "Oats Porridge (Water / Milk)"],
        "lunch": ["Steamed Brown Rice", "Steamed White Rice", "Sambar", "Curd Rice", "Lemon Rice", "Spinach (Keerai Kootu)", "Mixed Vegetable Poriyal", "Grilled Chicken Breast"],
        "dinner": ["Chapati (Whole Wheat)", "Appam", "Dal Tadka (Yellow Lentils)", "Sambar", "Paneer Bhurji / Grilled Paneer", "Tofu Stir Fry", "Cucumber Tomato Salad"],
        "snacks": ["Chickpea Sundal (Chana Sundal)", "Sprouted Moong Salad", "Spiced Buttermilk (Neer Mor)", "Banana", "Guava", "Plain Curd / Yogurt", "Boiled Egg"],
    },
    "north_indian": {
        "breakfast": ["Oats Porridge (Water / Milk)", "Chapati (Whole Wheat)", "Boiled Egg", "Paneer Bhurji / Grilled Paneer", "Banana", "Apple"],
        "lunch": ["Chapati (Whole Wheat)", "Steamed Brown Rice", "Dal Tadka (Yellow Lentils)", "Rajma Masala (Kidney Beans)", "Grilled Chicken Breast", "Cucumber Tomato Salad"],
        "dinner": ["Chapati (Whole Wheat)", "Dal Tadka (Yellow Lentils)", "Paneer Bhurji / Grilled Paneer", "Tofu Stir Fry", "Mixed Vegetable Poriyal", "Spinach (Keerai Kootu)"],
        "snacks": ["Roasted Makhana (Fox Nuts)", "Sprouted Moong Salad", "Plain Curd / Yogurt", "Guava", "Papaya (Diced)", "Mixed Roasted Nuts (Almonds & Peanuts)"],
    },
    "balanced_indian": {
        "breakfast": ["Idli", "Oats Porridge (Water / Milk)", "Plain Dosa", "Boiled Egg", "Upma (Rava)", "Sambar"],
        "lunch": ["Steamed Brown Rice", "Chapati (Whole Wheat)", "Sambar", "Dal Tadka (Yellow Lentils)", "Rajma Masala (Kidney Beans)", "Grilled Chicken Breast", "Mixed Vegetable Poriyal"],
        "dinner": ["Chapati (Whole Wheat)", "Tofu Stir Fry", "Paneer Bhurji / Grilled Paneer", "Dal Tadka (Yellow Lentils)", "Spinach (Keerai Kootu)", "Cucumber Tomato Salad"],
        "snacks": ["Chickpea Sundal (Chana Sundal)", "Sprouted Moong Salad", "Roasted Makhana (Fox Nuts)", "Banana", "Apple", "Spiced Buttermilk (Neer Mor)"],
    },
}


def is_food_safe_for_user(
    item: FoodItem,
    dietary_preference: str,
    allergies: list[str],
) -> bool:
    """Strictly check whether a FoodItem satisfies dietary preference and allergen exclusions."""
    if dietary_preference not in item.dietary_tags:
        return False
    blocked = {a.strip().lower() for a in allergies if a.strip()}
    item_allergens = {flag.strip().lower() for flag in item.allergen_flags}
    return not bool(blocked & item_allergens)


def get_safe_foods_for_user(db: Session, user: User) -> list[FoodItem]:
    """Load food items filtered strictly by the user's dietary preference and allergies."""
    ensure_foods_seeded(db)
    profile = _require_profile(user)
    all_foods = (
        db.query(FoodItem)
        .filter(
            or_(
                FoodItem.created_by_user_id.is_(None),
                FoodItem.created_by_user_id == user.id,
            )
        )
        .order_by(FoodItem.id.asc())
        .all()
    )
    safe = [
        item
        for item in all_foods
        if is_food_safe_for_user(item, profile.dietary_preference, profile.allergies)
    ]
    if not safe:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No catalog foods match all current dietary and allergy filters. Add custom safe foods first.",
        )
    return safe


def _round_serving(qty: float) -> float:
    return max(0.5, min(4.0, round(qty * 2.0) / 2.0))


def _materialize_meal_row(
    *,
    meal_category: str,
    food_item: FoodItem,
    serving_quantity: float,
) -> dict:
    qty = _round_serving(serving_quantity)
    return {
        "meal_category": meal_category,
        "food_item_id": food_item.id,
        "food_name": food_item.name,
        "serving_quantity": qty,
        "serving_unit": food_item.serving_unit,
        "calories": round(food_item.calories_per_serving * qty, 1),
        "protein_g": round(food_item.protein_g * qty, 1),
        "carbs_g": round(food_item.carbs_g * qty, 1),
        "fat_g": round(food_item.fat_g * qty, 1),
        "is_estimate": food_item.source_type != "reference",
    }


def _pick_slot_item(
    slot: str,
    regional_preference: str,
    safe_foods: list[FoodItem],
    used_ids: set[int],
) -> FoodItem:
    preferred_names = DEFAULT_SLOT_PREFERENCES.get(
        regional_preference,
        DEFAULT_SLOT_PREFERENCES["balanced_indian"],
    ).get(slot, [])
    by_name = {item.name: item for item in safe_foods}

    for name in preferred_names:
        candidate = by_name.get(name)
        if candidate is not None and candidate.id not in used_ids:
            return candidate

    for candidate in safe_foods:
        if candidate.id not in used_ids:
            return candidate

    return safe_foods[0]


def _balance_calorie_range(
    rows: list[dict],
    safe_by_id: dict[int, FoodItem],
    calorie_target: int,
) -> list[dict]:
    """Scale main meal quantities safely so total plan calories stay in a healthy range."""
    min_target = max(SAFE_CALORIE_FLOOR, round(calorie_target * 0.82))
    max_target = round(calorie_target * 1.2)

    for _ in range(8):
        total = sum(r["calories"] for r in rows)
        if total >= min_target:
            break
        # Boost the lowest-quantity non-snack item up to 3.0 servings
        scalable = [r for r in rows if r["meal_category"] != "snacks" and r["serving_quantity"] < 3.0]
        if not scalable:
            scalable = [r for r in rows if r["serving_quantity"] < 3.5]
        if not scalable:
            break
        target_row = min(scalable, key=lambda r: r["serving_quantity"])
        food = safe_by_id[target_row["food_item_id"]]
        updated = _materialize_meal_row(
            meal_category=target_row["meal_category"],
            food_item=food,
            serving_quantity=target_row["serving_quantity"] + 0.5,
        )
        target_row.update(updated)

    for _ in range(6):
        total = sum(r["calories"] for r in rows)
        if total <= max_target:
            break
        reducible = [r for r in rows if r["serving_quantity"] > 1.0]
        if not reducible:
            break
        target_row = max(reducible, key=lambda r: r["calories"])
        food = safe_by_id[target_row["food_item_id"]]
        updated = _materialize_meal_row(
            meal_category=target_row["meal_category"],
            food_item=food,
            serving_quantity=target_row["serving_quantity"] - 0.5,
        )
        target_row.update(updated)

    return rows


def _build_deterministic_meals(
    *,
    regional_preference: str,
    safe_foods: list[FoodItem],
    calorie_target: int,
) -> list[dict]:
    safe_by_id = {f.id: f for f in safe_foods}
    used_ids: set[int] = set()
    rows: list[dict] = []

    # Pick 2 items for breakfast/lunch/dinner when variety permits, 1–2 for snacks
    slot_counts = {"breakfast": 2, "lunch": 2, "dinner": 2, "snacks": 1}
    for slot in MEAL_SLOTS:
        for _ in range(slot_counts[slot]):
            item = _pick_slot_item(slot, regional_preference, safe_foods, used_ids)
            used_ids.add(item.id)
            base_qty = 2.0 if item.calories_per_serving < 130 and slot != "snacks" else 1.0
            rows.append(
                _materialize_meal_row(
                    meal_category=slot,
                    food_item=item,
                    serving_quantity=base_qty,
                )
            )

    return _balance_calorie_range(rows, safe_by_id, calorie_target)


def _to_plan_response(plan: DietPlan) -> DietPlanResponse:
    total_cal = round(sum(m.calories for m in plan.meals), 1)
    total_prot = round(sum(m.protein_g for m in plan.meals), 1)
    total_carbs = round(sum(m.carbs_g for m in plan.meals), 1)
    total_fat = round(sum(m.fat_g for m in plan.meals), 1)
    return DietPlanResponse(
        id=plan.id,
        title=plan.title,
        goal_type=plan.goal_type,
        regional_preference=plan.regional_preference,
        daily_calorie_target=plan.daily_calorie_target,
        dietary_preference=plan.dietary_preference,
        allergies_snapshot=plan.allergies_snapshot,
        generation_source=plan.generation_source,
        rationale=plan.rationale,
        is_saved=plan.is_saved,
        total_calories=total_cal,
        total_protein_g=total_prot,
        total_carbs_g=total_carbs,
        total_fat_g=total_fat,
        disclaimer=(
            "General wellness meal suggestions verified against your allergy/dietary profile "
            "and FitTrack AI nutrition catalog; not medical advice."
        ),
        created_at=plan.created_at,
        meals=[DietPlanMealResponse.model_validate(m) for m in plan.meals],
    )


def generate_diet_plan(
    db: Session,
    user: User,
    payload: DietPlanGenerateRequest,
) -> DietPlanResponse:
    """Generate a personalized diet plan with Gemini + strict DB allergy/nutrition validation."""
    ai_rate_limiter.check_or_raise(f"diet:{user.id}")
    profile = _require_profile(user)
    active_goal = get_active_goal(user)
    safe_foods = get_safe_foods_for_user(db, user)
    safe_by_id = {f.id: f for f in safe_foods}

    goal_type = active_goal.goal_type if active_goal else "general_fitness"
    raw_target = active_goal.daily_calorie_target if active_goal else 2000
    calorie_target = max(SAFE_CALORIE_FLOOR, raw_target)

    user_context = {
        "age": profile.age,
        "height_cm": profile.height_cm,
        "weight_kg": profile.weight_kg,
        "activity_level": profile.activity_level,
        "goal_type": goal_type,
        "daily_calorie_target": calorie_target,
        "dietary_preference": profile.dietary_preference,
        "allergies": profile.allergies,
        "regional_preference": payload.regional_preference,
        "available_foods_note": payload.available_foods_note,
    }
    safe_candidates = [
        {
            "food_item_id": f.id,
            "name": f.name,
            "category": f.regional_category,
            "serving_unit": f.serving_unit,
            "calories_per_serving": f.calories_per_serving,
            "protein_g": f.protein_g,
        }
        for f in safe_foods
    ]

    gemini_result = gemini_service.generate_structured_diet_plan(
        user_context=user_context,
        safe_candidates=safe_candidates,
    )

    validated_rows: list[dict] = []
    generation_source = "deterministic_fallback"
    title = f"{payload.regional_preference.replace('_', ' ').title()} Plan ({calorie_target} kcal)"
    rationale = (
        "Balanced meal plan built directly from FitTrack AI's allergy-filtered "
        "Indian & general nutrition database."
    )

    if gemini_result is not None:
        used_ids: set[int] = set()
        for pick in gemini_result.meals:
            food = safe_by_id.get(pick.food_item_id)
            if food is None:
                # Reject hallucinated or allergen-restricted food IDs
                continue
            if not is_food_safe_for_user(food, profile.dietary_preference, profile.allergies):
                continue
            validated_rows.append(
                _materialize_meal_row(
                    meal_category=pick.meal_category,
                    food_item=food,
                    serving_quantity=pick.serving_quantity,
                )
            )
            used_ids.add(food.id)

        # Ensure every meal slot has at least 1 safe item
        present_slots = {r["meal_category"] for r in validated_rows}
        for slot in MEAL_SLOTS:
            if slot not in present_slots:
                fallback_item = _pick_slot_item(
                    slot, payload.regional_preference, safe_foods, used_ids
                )
                used_ids.add(fallback_item.id)
                validated_rows.append(
                    _materialize_meal_row(
                        meal_category=slot,
                        food_item=fallback_item,
                        serving_quantity=1.0,
                    )
                )

        if validated_rows:
            validated_rows = _balance_calorie_range(validated_rows, safe_by_id, calorie_target)
            generation_source = "gemini_validated"
            title = gemini_result.title
            rationale = gemini_result.rationale

    if not validated_rows:
        validated_rows = _build_deterministic_meals(
            regional_preference=payload.regional_preference,
            safe_foods=safe_foods,
            calorie_target=calorie_target,
        )

    plan = DietPlan(
        user_id=user.id,
        title=title,
        goal_type=goal_type,
        regional_preference=payload.regional_preference,
        daily_calorie_target=calorie_target,
        dietary_preference=profile.dietary_preference,
        allergies_snapshot=list(profile.allergies),
        generation_source=generation_source,
        rationale=rationale,
        is_saved=payload.save_immediately,
    )
    db.add(plan)
    db.flush()

    for row in validated_rows:
        db.add(DietPlanMeal(diet_plan_id=plan.id, **row))

    db.commit()
    hydrated = (
        db.query(DietPlan)
        .options(joinedload(DietPlan.meals))
        .filter(DietPlan.id == plan.id)
        .one()
    )
    return _to_plan_response(hydrated)


def replace_diet_meal(
    db: Session,
    user: User,
    plan_id: int,
    meal_id: int,
    payload: DietMealReplaceRequest,
) -> DietPlanResponse:
    """Replace one meal item in a plan with a validated safe alternative."""
    ai_rate_limiter.check_or_raise(f"diet:{user.id}")
    profile = _require_profile(user)
    plan = (
        db.query(DietPlan)
        .options(joinedload(DietPlan.meals))
        .filter(DietPlan.id == plan_id, DietPlan.user_id == user.id)
        .first()
    )
    if plan is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Diet plan not found.")

    target_meal = next((m for m in plan.meals if m.id == meal_id), None)
    if target_meal is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Meal entry not found.")

    safe_foods = get_safe_foods_for_user(db, user)
    safe_by_id = {f.id: f for f in safe_foods}

    chosen_food: FoodItem | None = None
    chosen_qty = 1.0

    if payload.preferred_food_item_id is not None:
        candidate = safe_by_id.get(payload.preferred_food_item_id)
        if candidate is None or not is_food_safe_for_user(
            candidate, profile.dietary_preference, profile.allergies
        ):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Selected food violates dietary preference or allergy restrictions.",
            )
        chosen_food = candidate
        chosen_qty = (
            target_meal.calories / candidate.calories_per_serving
            if candidate.calories_per_serving > 0
            else 1.0
        )
    else:
        alternatives = [f for f in safe_foods if f.id != target_meal.food_item_id] or safe_foods
        gemini_pick = gemini_service.suggest_meal_replacement(
            meal_category=target_meal.meal_category,
            target_calories=target_meal.calories,
            current_food_name=target_meal.food_name,
            reason=payload.reason,
            safe_candidates=[
                {
                    "food_item_id": f.id,
                    "name": f.name,
                    "category": f.regional_category,
                    "serving_unit": f.serving_unit,
                    "calories_per_serving": f.calories_per_serving,
                    "protein_g": f.protein_g,
                }
                for f in alternatives
            ],
        )
        if gemini_pick is not None and gemini_pick.food_item_id in safe_by_id:
            candidate = safe_by_id[gemini_pick.food_item_id]
            if is_food_safe_for_user(candidate, profile.dietary_preference, profile.allergies):
                chosen_food = candidate
                chosen_qty = gemini_pick.serving_quantity

        if chosen_food is None:
            # Deterministic calorie-similar safe replacement
            chosen_food = min(
                alternatives,
                key=lambda f: abs(f.calories_per_serving - target_meal.calories),
            )
            chosen_qty = (
                target_meal.calories / chosen_food.calories_per_serving
                if chosen_food.calories_per_serving > 0
                else 1.0
            )

    materialized = _materialize_meal_row(
        meal_category=target_meal.meal_category,
        food_item=chosen_food,
        serving_quantity=chosen_qty,
    )
    for key, value in materialized.items():
        setattr(target_meal, key, value)

    db.add(target_meal)
    db.commit()
    db.refresh(plan)
    return _to_plan_response(plan)


def save_diet_plan(db: Session, user: User, plan_id: int) -> DietPlanResponse:
    """Mark a generated diet plan as saved."""
    plan = (
        db.query(DietPlan)
        .options(joinedload(DietPlan.meals))
        .filter(DietPlan.id == plan_id, DietPlan.user_id == user.id)
        .first()
    )
    if plan is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Diet plan not found.")
    plan.is_saved = True
    db.add(plan)
    db.commit()
    db.refresh(plan)
    return _to_plan_response(plan)


def list_diet_plans(db: Session, user: User, limit: int = 15) -> list[DietPlanResponse]:
    """List the user's generated and saved diet plans newest first."""
    plans = (
        db.query(DietPlan)
        .options(joinedload(DietPlan.meals))
        .filter(DietPlan.user_id == user.id)
        .order_by(DietPlan.created_at.desc())
        .limit(limit)
        .all()
    )
    return [_to_plan_response(plan) for plan in plans]


def get_diet_plan(db: Session, user: User, plan_id: int) -> DietPlanResponse:
    """Fetch a single diet plan owned by the user."""
    plan = (
        db.query(DietPlan)
        .options(joinedload(DietPlan.meals))
        .filter(DietPlan.id == plan_id, DietPlan.user_id == user.id)
        .first()
    )
    if plan is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Diet plan not found.")
    return _to_plan_response(plan)
