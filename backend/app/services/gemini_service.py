from functools import lru_cache
import json
import logging
from typing import Literal

from google import genai
from google.genai import types
from pydantic import BaseModel, Field

from app.core.config import get_settings

logger = logging.getLogger(__name__)


class GeminiMealPick(BaseModel):
    meal_category: Literal["breakfast", "lunch", "dinner", "snacks"]
    food_item_id: int
    serving_quantity: float = Field(ge=0.5, le=4.0)


class GeminiDietPlanOutput(BaseModel):
    title: str = Field(min_length=3, max_length=120)
    rationale: str = Field(min_length=5, max_length=400)
    meals: list[GeminiMealPick] = Field(min_length=4, max_length=12)


class GeminiMealReplacementOutput(BaseModel):
    food_item_id: int
    serving_quantity: float = Field(ge=0.5, le=4.0)
    reason: str = Field(min_length=3, max_length=250)


class GeminiFoodPrediction(BaseModel):
    dish_name: str = Field(min_length=2, max_length=100)
    confidence_note: str = Field(min_length=3, max_length=200)


class GeminiFoodRecognitionOutput(BaseModel):
    primary_dish: str = Field(min_length=2, max_length=100)
    portion_observation: str = Field(min_length=3, max_length=250)
    candidates: list[GeminiFoodPrediction] = Field(min_length=1, max_length=4)


def is_gemini_configured() -> bool:
    """Return True if a non-empty Gemini API key is configured in backend settings."""
    settings = get_settings()
    return bool(settings.gemini_api_key and settings.gemini_api_key.strip())


_FALLBACK_GEMINI_MODELS = ("gemini-3.5-flash-lite", "gemini-3.1-flash-lite")


@lru_cache(maxsize=6)
def _get_cached_client(api_key: str, timeout_ms: int) -> genai.Client:
    return genai.Client(
        api_key=api_key,
        http_options=types.HttpOptions(
            timeout=timeout_ms,
            retry_options=types.HttpRetryOptions(attempts=2),
        ),
    )


def _create_client(timeout_ms: int = 15_000) -> genai.Client:
    settings = get_settings()
    return _get_cached_client(settings.gemini_api_key.strip(), timeout_ms)


def _generate_content_with_fallback(
    *,
    client: genai.Client,
    primary_model: str,
    contents: object,
    config: types.GenerateContentConfig,
):
    """Try primary_model then lightweight Flash alternatives on transient availability errors."""
    candidates: list[str] = []
    for name in (primary_model, *_FALLBACK_GEMINI_MODELS):
        cleaned = (name or "").strip()
        if cleaned and cleaned not in candidates:
            candidates.append(cleaned)

    last_exc: Exception | None = None
    for model_name in candidates:
        try:
            return client.models.generate_content(
                model=model_name,
                contents=contents,
                config=config,
            )
        except Exception as exc:
            last_exc = exc
            logger.warning("Gemini model '%s' failed: %s", model_name, exc)
    assert last_exc is not None
    raise last_exc


def generate_structured_diet_plan(
    *,
    user_context: dict,
    safe_candidates: list[dict],
) -> GeminiDietPlanOutput | None:
    """Request a structured JSON meal plan from Gemini using only safe food catalog IDs."""
    if not is_gemini_configured() or not safe_candidates:
        return None

    settings = get_settings()
    prompt = (
        "You are a fitness nutrition planning assistant providing general wellness guidance "
        "(not medical advice). Select a balanced 1-day meal plan covering breakfast, lunch, "
        "dinner, and snacks using ONLY the provided safe_candidates food_item_id values.\n"
        "Requirements:\n"
        "- Include at least 1 item in each of breakfast, lunch, dinner, and snacks.\n"
        "- Aim close to the user's daily_calorie_target without going below 1200 kcal.\n"
        "- Favor the user's regional_preference and available_foods_note when matching items.\n"
        "- Choose realistic serving_quantity values (e.g. 0.5, 1.0, 1.5, 2.0, 3.0).\n"
        f"User context: {json.dumps(user_context)}\n"
        f"Safe food candidates: {json.dumps(safe_candidates)}"
    )

    try:
        client = _create_client(timeout_ms=15_000)
        response = _generate_content_with_fallback(
            client=client,
            primary_model=settings.gemini_model,
            contents=prompt,
            config=types.GenerateContentConfig(
                response_mime_type="application/json",
                response_schema=GeminiDietPlanOutput,
                temperature=0.35,
            ),
        )
        if not response.text:
            return None
        return GeminiDietPlanOutput.model_validate_json(response.text)
    except Exception as exc:
        logger.warning("Gemini diet plan generation failed, falling back cleanly: %s", exc)
        return None


def suggest_meal_replacement(
    *,
    meal_category: str,
    target_calories: float,
    current_food_name: str,
    reason: str | None,
    safe_candidates: list[dict],
) -> GeminiMealReplacementOutput | None:
    """Ask Gemini to select a replacement item from verified safe candidates."""
    if not is_gemini_configured() or not safe_candidates:
        return None

    settings = get_settings()
    prompt = (
        "Pick one replacement food from safe_candidates for a single meal slot.\n"
        f"Meal category: {meal_category}\n"
        f"Replacing food: {current_food_name}\n"
        f"Approximate calorie target for this slot item: {round(target_calories)} kcal\n"
        f"User reason: {reason or 'Wants variety'}\n"
        "Select a food_item_id from safe_candidates and a realistic serving_quantity (0.5 to 4.0).\n"
        f"Safe candidates: {json.dumps(safe_candidates)}"
    )

    try:
        client = _create_client(timeout_ms=12_000)
        response = _generate_content_with_fallback(
            client=client,
            primary_model=settings.gemini_model,
            contents=prompt,
            config=types.GenerateContentConfig(
                response_mime_type="application/json",
                response_schema=GeminiMealReplacementOutput,
                temperature=0.3,
            ),
        )
        if not response.text:
            return None
        return GeminiMealReplacementOutput.model_validate_json(response.text)
    except Exception as exc:
        logger.warning("Gemini meal replacement failed, using deterministic fallback: %s", exc)
        return None


def identify_food_from_image(
    *,
    image_bytes: bytes,
    mime_type: str,
    catalog_names: list[str],
) -> GeminiFoodRecognitionOutput | None:
    """Identify likely dishes in a meal photo via Gemini Vision without claiming exact calories."""
    if not is_gemini_configured():
        return None

    settings = get_settings()
    prompt = (
        "Identify the likely food dish(es) shown in this photograph, prioritizing Indian "
        "and South Indian dishes when applicable. Do not claim exact calories or exact gram "
        "weights from a photograph alone.\n"
        f"Known database food names to prefer when matching: {', '.join(catalog_names[:60])}\n"
        "Return primary_dish, a brief portion_observation noting visual uncertainty, and "
        "1 to 3 candidate dish predictions."
    )

    try:
        client = _create_client(timeout_ms=18_000)
        response = _generate_content_with_fallback(
            client=client,
            primary_model=settings.gemini_model,
            contents=[
                types.Part.from_bytes(data=image_bytes, mime_type=mime_type),
                prompt,
            ],
            config=types.GenerateContentConfig(
                response_mime_type="application/json",
                response_schema=GeminiFoodRecognitionOutput,
                temperature=0.2,
            ),
        )
        if not response.text:
            return None
        return GeminiFoodRecognitionOutput.model_validate_json(response.text)
    except Exception as exc:
        logger.warning("Gemini food vision identification failed: %s", exc)
        return None


def answer_fitness_question(
    *,
    user_question: str,
    user_context: dict,
    history: list[dict[str, str]],
) -> str | None:
    """Answer user fitness/nutrition questions grounded strictly in real DB records."""
    if not is_gemini_configured():
        return None

    settings = get_settings()
    history_lines = "\n".join(
        f"{msg['role'].upper()}: {msg['content']}" for msg in history[-6:]
    )
    prompt = (
        "You are FitTrack AI, a helpful personal fitness and nutrition assistant.\n"
        "STRICT RULES:\n"
        "1. Rely ONLY on the provided user_context facts when citing the user's logged "
        "workouts, reps, calories, protein, water, or profile. Never invent missing records.\n"
        "2. Respect the user's dietary_preference and allergies strictly when suggesting foods.\n"
        "3. Present guidance as general wellness support, never medical advice.\n"
        "4. Be concise, clear, and encouraging.\n"
        f"Verified User Data Context:\n{json.dumps(user_context)}\n"
        f"Recent Conversation:\n{history_lines or 'None'}\n"
        f"User Question: {user_question}"
    )

    try:
        client = _create_client(timeout_ms=15_000)
        response = _generate_content_with_fallback(
            client=client,
            primary_model=settings.gemini_model,
            contents=prompt,
            config=types.GenerateContentConfig(temperature=0.4),
        )
        return response.text.strip() if response.text else None
    except Exception as exc:
        logger.warning("Gemini assistant chat failed, falling back cleanly: %s", exc)
        return None


def explain_weekly_progress(*, metrics_snapshot: dict) -> str | None:
    """Summarize pre-computed weekly workout and nutrition metrics without inventing numbers."""
    if not is_gemini_configured():
        return None

    settings = get_settings()
    prompt = (
        "Summarize the user's weekly FitTrack AI progress in 3-4 clear sentences using ONLY "
        "the numbers provided in metrics_snapshot. Do not fabricate missing sessions or claim "
        "medical causation.\n"
        f"metrics_snapshot: {json.dumps(metrics_snapshot)}"
    )

    try:
        client = _create_client(timeout_ms=15_000)
        response = _generate_content_with_fallback(
            client=client,
            primary_model=settings.gemini_model,
            contents=prompt,
            config=types.GenerateContentConfig(temperature=0.35),
        )
        return response.text.strip() if response.text else None
    except Exception as exc:
        logger.warning("Gemini weekly progress summary failed: %s", exc)
        return None


def explain_food_alternatives(
    *,
    original_food: dict,
    alternatives: list[dict],
    preference_note: str | None,
) -> str | None:
    """Explain verified nutritional comparisons for food swaps."""
    if not is_gemini_configured() or not alternatives:
        return None

    settings = get_settings()
    prompt = (
        "Briefly explain (2-3 sentences) why the verified alternatives below compare well "
        "against the original food, citing ONLY the exact database numbers provided.\n"
        f"Original food: {json.dumps(original_food)}\n"
        f"Verified safe alternatives: {json.dumps(alternatives)}\n"
        f"User note: {preference_note or 'None'}"
    )

    try:
        client = _create_client(timeout_ms=12_000)
        response = _generate_content_with_fallback(
            client=client,
            primary_model=settings.gemini_model,
            contents=prompt,
            config=types.GenerateContentConfig(temperature=0.3),
        )
        return response.text.strip() if response.text else None
    except Exception as exc:
        logger.warning("Gemini food alternatives explanation failed: %s", exc)
        return None
