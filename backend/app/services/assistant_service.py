from datetime import UTC, datetime, time, timedelta

from fastapi import HTTPException, status
from sqlalchemy import or_
from sqlalchemy.orm import Session, joinedload

from app.core.rate_limit import ai_rate_limiter
from app.models.food import FoodItem, FoodLog
from app.models.tracking import WaterLog
from app.models.user import User
from app.models.workout import WorkoutSession
from app.schemas.assistant import (
    AssistantChatRequest,
    AssistantChatResponse,
    FoodAlternativeComparison,
    FoodAlternativeRequest,
    FoodAlternativeResponse,
)
from app.services import gemini_service
from app.services.auth_service import get_active_goal
from app.services.diet_service import get_safe_foods_for_user
from app.services.food_service import _to_food_item_response, ensure_foods_seeded
from app.services.profile_service import _require_profile


def _build_user_context(db: Session, user: User) -> dict:
    profile = _require_profile(user)
    active_goal = get_active_goal(user)
    safe_foods = get_safe_foods_for_user(db, user)

    today = datetime.now(UTC).date()
    today_start = datetime.combine(today, time.min, tzinfo=UTC)
    today_end = today_start + timedelta(days=1)
    week_start = today_start - timedelta(days=6)

    today_foods = (
        db.query(FoodLog)
        .filter(
            FoodLog.user_id == user.id,
            FoodLog.logged_at >= today_start,
            FoodLog.logged_at < today_end,
        )
        .all()
    )
    today_waters = (
        db.query(WaterLog)
        .filter(
            WaterLog.user_id == user.id,
            WaterLog.logged_at >= today_start,
            WaterLog.logged_at < today_end,
        )
        .all()
    )
    week_workouts = (
        db.query(WorkoutSession)
        .options(joinedload(WorkoutSession.exercise))
        .filter(
            WorkoutSession.user_id == user.id,
            WorkoutSession.status == "completed",
            WorkoutSession.started_at >= week_start,
        )
        .order_by(WorkoutSession.started_at.desc())
        .all()
    )

    today_workouts = [w for w in week_workouts if w.started_at >= today_start]

    return {
        "name": profile.name,
        "goal_type": active_goal.goal_type if active_goal else "general_fitness",
        "activity_level": profile.activity_level,
        "dietary_preference": profile.dietary_preference,
        "allergies": profile.allergies,
        "preferred_language": profile.preferred_language,
        "targets": {
            "daily_calorie_target": active_goal.daily_calorie_target if active_goal else 2000,
            "daily_protein_g": active_goal.daily_protein_g if active_goal else 75,
            "daily_carbs_g": active_goal.daily_carbs_g if active_goal else 250,
            "daily_fat_g": active_goal.daily_fat_g if active_goal else 60,
            "daily_water_ml": active_goal.daily_water_ml if active_goal else 2500,
            "target_workouts_per_week": active_goal.target_workouts_per_week if active_goal else 4,
        },
        "today_summary": {
            "date": today.isoformat(),
            "calories_consumed": round(sum(f.calories for f in today_foods), 1),
            "protein_consumed_g": round(sum(f.protein_g for f in today_foods), 1),
            "carbs_consumed_g": round(sum(f.carbs_g for f in today_foods), 1),
            "fat_consumed_g": round(sum(f.fat_g for f in today_foods), 1),
            "water_consumed_ml": int(sum(w.amount_ml for w in today_waters)),
            "meals_logged_count": len(today_foods),
            "workouts_today_count": len(today_workouts),
        },
        "last_7_days_workouts": {
            "sessions_completed": len(week_workouts),
            "total_reps": sum(w.total_reps for w in week_workouts),
            "total_minutes": round(sum(w.duration_seconds for w in week_workouts) / 60),
            "estimated_calories_burned": round(sum(w.estimated_calories for w in week_workouts), 1),
            "recent_exercises": [
                {
                    "exercise": w.exercise.name,
                    "reps": w.total_reps,
                    "avg_form_score": w.avg_form_score,
                }
                for w in week_workouts[:5]
            ],
        },
        "safe_sample_foods": [
            {
                "name": f.name,
                "calories": f.calories_per_serving,
                "protein_g": f.protein_g,
                "serving_unit": f.serving_unit,
            }
            for f in safe_foods[:12]
        ],
    }


def _deterministic_assistant_reply(
    db: Session,
    user: User,
    question: str,
    ctx: dict,
) -> str:
    q = question.lower()
    today = ctx["today_summary"]
    targets = ctx["targets"]
    week = ctx["last_7_days_workouts"]

    if "protein" in q:
        remaining = max(0.0, round(targets["daily_protein_g"] - today["protein_consumed_g"], 1))
        protein_picks = sorted(
            get_safe_foods_for_user(db, user),
            key=lambda f: f.protein_g,
            reverse=True,
        )[:3]
        pick_text = ", ".join(f"{p.name} ({p.protein_g}g)" for p in protein_picks)
        return (
            f"Today you have consumed {today['protein_consumed_g']}g of protein out of your "
            f"{targets['daily_protein_g']}g daily target ({remaining}g remaining). "
            f"Safe protein-rich options matching your profile include: {pick_text}."
        )

    if "instead of" in q or "replace" in q or "parotta" in q:
        target_token = "parotta" if "parotta" in q else q.split("instead of")[-1].strip(" ?!.")
        if target_token:
            try:
                swap = compare_food_alternatives(
                    db,
                    user,
                    FoodAlternativeRequest(food_name=target_token),
                )
                top = swap.alternatives[0]
                return (
                    f"Instead of {swap.original_food.name} ({swap.original_food.calories_per_serving} kcal), "
                    f"you can try {top.alternative.name} ({top.alternative.calories_per_serving} kcal, "
                    f"{top.alternative.protein_g}g protein). {top.comparison_summary}"
                )
            except HTTPException:
                pass

    if "breakfast" in q or "meal" in q or "eat" in q:
        safe = get_safe_foods_for_user(db, user)
        breakfast_picks = [
            f for f in safe if f.name in ("Idli", "Plain Dosa", "Oats Porridge (Water / Milk)", "Sambar", "Boiled Egg", "Appam")
        ] or safe[:3]
        picks = "; ".join(
            f"{item.name} ({item.calories_per_serving} kcal, {item.protein_g}g protein per {item.serving_unit})"
            for item in breakfast_picks[:3]
        )
        return (
            f"Based on your {ctx['dietary_preference']} preference "
            f"(allergies excluded: {', '.join(ctx['allergies']) or 'none'}), "
            f"here are balanced database-verified options: {picks}."
        )

    if "workout" in q or "exercise" in q or "week" in q:
        if "summarise" in q or "summarize" in q or "this week" in q or "history" in q:
            return (
                f"Over the last 7 days, you completed {week['sessions_completed']} workout session(s) "
                f"with {week['total_reps']} total repetitions over {week['total_minutes']} minutes "
                f"(estimated {week['estimated_calories_burned']} kcal burned)."
            )
        return (
            f"You have completed {today['workouts_today_count']} workout(s) today and "
            f"{week['sessions_completed']}/{targets['target_workouts_per_week']} this week. "
            "Try a guided Squats or Push-ups session in the AI Webcam Workout Tracker focusing "
            "on full depth and steady posture."
        )

    if "goal" in q or "progress" in q or "following" in q:
        return (
            f"For your {ctx['goal_type'].replace('_', ' ')} goal: today you logged "
            f"{today['calories_consumed']}/{targets['daily_calorie_target']} kcal, "
            f"{today['protein_consumed_g']}/{targets['daily_protein_g']}g protein, "
            f"{today['water_consumed_ml']}/{targets['daily_water_ml']} ml water, and "
            f"{week['sessions_completed']}/{targets['target_workouts_per_week']} workouts this week."
        )

    return (
        f"Here is your live snapshot ({today['date']}): "
        f"{today['calories_consumed']}/{targets['daily_calorie_target']} kcal consumed, "
        f"{today['protein_consumed_g']}/{targets['daily_protein_g']}g protein, "
        f"{today['water_consumed_ml']}/{targets['daily_water_ml']} ml water, and "
        f"{week['sessions_completed']} workout(s) in the past 7 days. "
        "Ask about today's workout, breakfast suggestions, protein progress, or food swaps!"
    )


def chat_with_assistant(
    db: Session,
    user: User,
    payload: AssistantChatRequest,
) -> AssistantChatResponse:
    """Answer fitness and nutrition questions using real user records and Gemini fallback."""
    ai_rate_limiter.check_or_raise(f"chat:{user.id}")
    ctx = _build_user_context(db, user)

    gemini_reply = gemini_service.answer_fitness_question(
        user_question=payload.message,
        user_context=ctx,
        history=[h.model_dump() for h in payload.history],
    )

    if gemini_reply:
        reply = gemini_reply
        source = "gemini_grounded"
    else:
        reply = _deterministic_assistant_reply(db, user, payload.message, ctx)
        source = "deterministic_fallback"

    return AssistantChatResponse(
        reply=reply,
        source=source,
        referenced_data_note=(
            f"Grounded in your PostgreSQL records as of {ctx['today_summary']['date']} "
            f"({ctx['today_summary']['meals_logged_count']} meals today, "
            f"{ctx['last_7_days_workouts']['sessions_completed']} workouts in 7 days)."
        ),
        disclaimer="General wellness guidance based on your logged records; not medical advice.",
    )


def compare_food_alternatives(
    db: Session,
    user: User,
    payload: FoodAlternativeRequest,
) -> FoodAlternativeResponse:
    """Suggest safe food replacements with verified PostgreSQL nutritional comparisons."""
    ai_rate_limiter.check_or_raise(f"swap:{user.id}")
    ensure_foods_seeded(db)
    profile = _require_profile(user)
    active_goal = get_active_goal(user)
    goal_type = active_goal.goal_type if active_goal else "general_fitness"

    query = payload.food_name.strip()
    all_foods = (
        db.query(FoodItem)
        .filter(
            or_(
                FoodItem.created_by_user_id.is_(None),
                FoodItem.created_by_user_id == user.id,
            )
        )
        .all()
    )

    original = next(
        (f for f in all_foods if f.name.lower() == query.lower()),
        None,
    ) or next(
        (f for f in all_foods if query.lower() in f.name.lower()),
        None,
    )
    if original is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Food '{payload.food_name}' not found in nutrition database.",
        )

    safe_foods = [
        f for f in get_safe_foods_for_user(db, user) if f.id != original.id
    ]

    # Score alternatives by goal alignment, category affinity, and protein/calorie efficiency
    def score_alternative(item: FoodItem) -> float:
        same_role = 15.0 if item.regional_category in (original.regional_category, "north_indian", "south_indian", "staple") else 0.0
        cal_savings = max(-50.0, original.calories_per_serving - item.calories_per_serving) * 0.25
        prot_bonus = (item.protein_g - original.protein_g) * (4.0 if goal_type == "muscle_gain" else 2.0)
        if goal_type == "weight_loss":
            return same_role + cal_savings * 1.5 + prot_bonus
        return same_role + prot_bonus + cal_savings * 0.5

    ranked = sorted(safe_foods, key=score_alternative, reverse=True)[:3]

    comparisons: list[FoodAlternativeComparison] = []
    for alt in ranked:
        cal_diff = round(alt.calories_per_serving - original.calories_per_serving, 1)
        prot_diff = round(alt.protein_g - original.protein_g, 1)
        cal_phrase = (
            f"{abs(cal_diff)} kcal lower"
            if cal_diff < 0
            else (f"{cal_diff} kcal higher" if cal_diff > 0 else "same calories")
        )
        prot_phrase = (
            f"+{prot_diff}g protein"
            if prot_diff > 0
            else f"{prot_diff}g protein"
        )
        comparisons.append(
            FoodAlternativeComparison(
                alternative=_to_food_item_response(alt),
                calorie_difference=cal_diff,
                protein_difference_g=prot_diff,
                comparison_summary=f"{cal_phrase}, {prot_phrase} per serving ({alt.serving_unit}).",
            )
        )

    gemini_explanation = gemini_service.explain_food_alternatives(
        original_food={
            "name": original.name,
            "calories": original.calories_per_serving,
            "protein_g": original.protein_g,
            "serving_unit": original.serving_unit,
        },
        alternatives=[
            {
                "name": c.alternative.name,
                "calories": c.alternative.calories_per_serving,
                "protein_g": c.alternative.protein_g,
                "summary": c.comparison_summary,
            }
            for c in comparisons
        ],
        preference_note=payload.preference_note,
    )

    if gemini_explanation:
        explanation = gemini_explanation
        source = "gemini_grounded"
    else:
        explanation = (
            f"All alternatives respect your {profile.dietary_preference} diet "
            f"(excluding allergies: {', '.join(profile.allergies) or 'none'}) and use "
            f"verified FitTrack AI catalog nutrition."
        )
        source = "deterministic_fallback"

    return FoodAlternativeResponse(
        original_food=_to_food_item_response(original),
        alternatives=comparisons,
        explanation=explanation,
        source=source,
        disclaimer="Nutritional comparisons use database reference/estimate values; not medical advice.",
    )
