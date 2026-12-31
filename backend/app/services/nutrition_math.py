from dataclasses import dataclass

ACTIVITY_MULTIPLIERS: dict[str, float] = {
    "sedentary": 1.2,
    "light": 1.375,
    "moderate": 1.55,
    "active": 1.725,
    "very_active": 1.9,
}

GOAL_CALORIE_ADJUSTMENT: dict[str, int] = {
    "weight_loss": -450,
    "muscle_gain": 300,
    "weight_maintenance": 0,
    "general_fitness": 0,
}

MIN_SAFE_CALORIES_DEFAULT = 1200
MIN_SAFE_CALORIES_MALE = 1500
MAX_SAFE_CALORIES = 5000


@dataclass(frozen=True)
class NutritionTargets:
    """Calculated daily nutrition and hydration targets with safety metadata."""

    goal_type: str
    daily_calorie_target: int
    daily_protein_g: int
    daily_carbs_g: int
    daily_fat_g: int
    daily_water_ml: int
    used_defaults: bool
    note: str


def calculate_recommended_targets(
    *,
    age: int | None,
    gender: str | None,
    height_cm: float | None,
    weight_kg: float | None,
    activity_level: str,
    goal_type: str,
) -> NutritionTargets:
    """Compute safe daily calorie, macro, and water estimates using Mifflin-St Jeor."""
    used_defaults = any(v is None for v in (age, height_cm, weight_kg))
    eff_age = age if age is not None else 25
    eff_height = height_cm if height_cm is not None else 168.0
    eff_weight = weight_kg if weight_kg is not None else 65.0

    if gender == "male":
        gender_offset = 5.0
        min_floor = MIN_SAFE_CALORIES_MALE
    elif gender == "female":
        gender_offset = -161.0
        min_floor = MIN_SAFE_CALORIES_DEFAULT
    else:
        # Neutral midpoint when gender is omitted or non-binary.
        gender_offset = -78.0
        min_floor = MIN_SAFE_CALORIES_DEFAULT

    bmr = (10.0 * eff_weight) + (6.25 * eff_height) - (5.0 * eff_age) + gender_offset
    multiplier = ACTIVITY_MULTIPLIERS.get(activity_level, 1.55)
    tdee = bmr * multiplier
    adjustment = GOAL_CALORIE_ADJUSTMENT.get(goal_type, 0)

    raw_calories = round(tdee + adjustment)
    safe_calories = max(min_floor, min(MAX_SAFE_CALORIES, raw_calories))

    if goal_type == "muscle_gain":
        protein_g = round(max(60.0, eff_weight * 1.6))
        fat_ratio = 0.25
    elif goal_type == "weight_loss":
        protein_g = round(max(55.0, eff_weight * 1.5))
        fat_ratio = 0.27
    else:
        protein_g = round(max(50.0, eff_weight * 1.2))
        fat_ratio = 0.28

    fat_g = max(30, round((safe_calories * fat_ratio) / 9.0))
    remaining_kcal = max(200, safe_calories - (protein_g * 4) - (fat_g * 9))
    carbs_g = max(50, round(remaining_kcal / 4.0))

    water_ml = max(2000, min(4000, round(eff_weight * 35 / 50) * 50))

    note = (
        "Estimated using default body metrics until you add your age, height, and weight. "
        if used_defaults
        else "Estimated using Mifflin-St Jeor TDEE equations. "
    ) + "General wellness guidance only, not medical advice."

    return NutritionTargets(
        goal_type=goal_type,
        daily_calorie_target=safe_calories,
        daily_protein_g=protein_g,
        daily_carbs_g=carbs_g,
        daily_fat_g=fat_g,
        daily_water_ml=water_ml,
        used_defaults=used_defaults,
        note=note,
    )


def estimate_exercise_calories(
    *,
    met_value: float,
    weight_kg: float | None,
    duration_seconds: int,
) -> float:
    """Estimate calories burned using: MET * 3.5 * weight_kg / 200 * duration_minutes."""
    if duration_seconds <= 0 or met_value <= 0:
        return 0.0
    effective_weight = weight_kg if (weight_kg is not None and weight_kg > 0) else 65.0
    duration_minutes = duration_seconds / 60.0
    calories = met_value * 3.5 * effective_weight / 200.0 * duration_minutes
    return round(calories, 1)
