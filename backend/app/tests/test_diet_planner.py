from fastapi.testclient import TestClient

from app.core.rate_limit import ai_rate_limiter
from app.services import gemini_service
from app.services.gemini_service import GeminiDietPlanOutput, GeminiMealPick


def _register_restricted_user(client: TestClient) -> dict[str, str]:
    res = client.post(
        "/api/v1/auth/register",
        json={
            "email": "meera@example.com",
            "password": "StrongPassword123",
            "name": "Meera Sundar",
            "age": 22,
            "gender": "female",
            "height_cm": 160.0,
            "weight_kg": 58.0,
            "fitness_goal": "weight_loss",
            "activity_level": "moderate",
            "dietary_preference": "vegetarian",
            "allergies": ["peanuts", "dairy"],
            "preferred_language": "ta-IN",
        },
    )
    assert res.status_code == 201
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


def test_diet_plan_fallback_respects_allergies_and_safe_calories(client: TestClient) -> None:
    ai_rate_limiter.reset()
    headers = _register_restricted_user(client)

    gen_res = client.post(
        "/api/v1/diet-plans/generate",
        headers=headers,
        json={"regional_preference": "south_indian", "save_immediately": False},
    )
    assert gen_res.status_code == 201
    plan = gen_res.json()
    assert plan["generation_source"] == "deterministic_fallback"
    assert plan["total_calories"] >= 1200

    meal_categories = {m["meal_category"] for m in plan["meals"]}
    assert meal_categories == {"breakfast", "lunch", "dinner", "snacks"}

    # Ensure zero dairy/peanut/non-veg items slipped in
    all_foods = client.get("/api/v1/foods?limit=100", headers=headers).json()
    foods_by_id = {f["id"]: f for f in all_foods}
    for meal in plan["meals"]:
        food = foods_by_id[meal["food_item_id"]]
        assert "vegetarian" in food["dietary_tags"]
        assert "peanuts" not in food["allergen_flags"]
        assert "dairy" not in food["allergen_flags"]

    # Save plan and check history
    save_res = client.post(f"/api/v1/diet-plans/{plan['id']}/save", headers=headers)
    assert save_res.status_code == 200
    assert save_res.json()["is_saved"] is True

    list_res = client.get("/api/v1/diet-plans", headers=headers)
    assert list_res.status_code == 200
    assert len(list_res.json()) == 1


def test_diet_plan_gemini_validation_blocks_unsafe_suggestions(
    client: TestClient,
    monkeypatch,
) -> None:
    ai_rate_limiter.reset()
    headers = _register_restricted_user(client)

    all_foods = client.get("/api/v1/foods?limit=100", headers=headers).json()
    by_name = {f["name"]: f for f in all_foods}

    # Intentionally make mocked Gemini propose forbidden items (Curd Rice -> dairy, Chicken -> non-veg)
    mock_output = GeminiDietPlanOutput(
        title="Mocked Gemini South Indian Plan",
        rationale="Mocked test output to verify safety validation gate.",
        meals=[
            GeminiMealPick(
                meal_category="breakfast",
                food_item_id=by_name["Idli"]["id"],
                serving_quantity=3.0,
            ),
            GeminiMealPick(
                meal_category="lunch",
                food_item_id=by_name["Curd Rice"]["id"],  # dairy allergen -> must be rejected!
                serving_quantity=2.0,
            ),
            GeminiMealPick(
                meal_category="dinner",
                food_item_id=by_name["Grilled Chicken Breast"]["id"],  # non-veg -> must be rejected!
                serving_quantity=1.0,
            ),
            GeminiMealPick(
                meal_category="snacks",
                food_item_id=by_name["Chickpea Sundal (Chana Sundal)"]["id"],
                serving_quantity=1.0,
            ),
        ],
    )

    monkeypatch.setattr(
        gemini_service,
        "generate_structured_diet_plan",
        lambda **kwargs: mock_output,
    )

    gen_res = client.post(
        "/api/v1/diet-plans/generate",
        headers=headers,
        json={"regional_preference": "south_indian", "save_immediately": True},
    )
    assert gen_res.status_code == 201
    plan = gen_res.json()
    assert plan["generation_source"] == "gemini_validated"
    meal_names = [m["food_name"] for m in plan["meals"]]
    assert "Curd Rice" not in meal_names
    assert "Grilled Chicken Breast" not in meal_names
    assert {"breakfast", "lunch", "dinner", "snacks"} == {m["meal_category"] for m in plan["meals"]}

    # Attempt manual swap to forbidden Lemon Rice (peanuts) -> 400 error
    first_meal_id = plan["meals"][0]["id"]
    bad_swap = client.post(
        f"/api/v1/diet-plans/{plan['id']}/replace-meal/{first_meal_id}",
        headers=headers,
        json={"preferred_food_item_id": by_name["Lemon Rice"]["id"]},
    )
    assert bad_swap.status_code == 400

    # Valid swap (automatic safe alternative)
    ok_swap = client.post(
        f"/api/v1/diet-plans/{plan['id']}/replace-meal/{first_meal_id}",
        headers=headers,
        json={"reason": "Want something different for breakfast"},
    )
    assert ok_swap.status_code == 200
    assert ok_swap.json()["meals"][0]["food_name"] != plan["meals"][0]["food_name"]
