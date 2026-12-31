from fastapi.testclient import TestClient


def _register_and_get_headers(client: TestClient) -> dict[str, str]:
    res = client.post(
        "/api/v1/auth/register",
        json={
            "email": "divya@example.com",
            "password": "StrongPassword123",
            "name": "Divya Krishnan",
            "age": 24,
            "gender": "female",
            "height_cm": 162.0,
            "weight_kg": 56.0,
            "fitness_goal": "weight_maintenance",
            "activity_level": "moderate",
            "dietary_preference": "vegetarian",
            "allergies": ["peanuts"],
            "preferred_language": "ta-IN",
        },
    )
    assert res.status_code == 201
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


def test_food_catalog_seed_search_and_allergy_filter(client: TestClient) -> None:
    headers = _register_and_get_headers(client)

    all_res = client.get("/api/v1/foods?limit=100", headers=headers)
    assert all_res.status_code == 200
    names = [item["name"].lower() for item in all_res.json()]

    # Verify required Indian/South Indian items are present
    for expected in ["idli", "plain dosa", "ven pongal", "sambar", "curd rice", "lemon rice", "chapati", "parotta", "appam", "upma", "rice", "banana", "poriyal"]:
        assert any(expected in name for name in names), f"Missing seeded food: {expected}"

    # Search by query
    dosa_res = client.get("/api/v1/foods?q=dosa", headers=headers)
    assert dosa_res.status_code == 200
    assert any("Dosa" in item["name"] for item in dosa_res.json())

    # Respect user's profile constraints (vegetarian + no peanuts -> excludes Lemon Rice & Boiled Egg)
    safe_res = client.get("/api/v1/foods?respect_profile_constraints=true&limit=100", headers=headers)
    assert safe_res.status_code == 200
    safe_names = [item["name"] for item in safe_res.json()]
    assert "Lemon Rice" not in safe_names
    assert "Boiled Egg" not in safe_names
    assert "Grilled Chicken Breast" not in safe_names
    assert "Idli" in safe_names


def test_food_diary_crud_scaling_and_dashboard_integration(client: TestClient) -> None:
    headers = _register_and_get_headers(client)

    # Locate Idli item
    foods = client.get("/api/v1/foods?q=Idli", headers=headers).json()
    idli = next(item for item in foods if item["name"] == "Idli")

    # Log 3 Idlis for breakfast -> calories = 58 * 3 = 174.0, protein = 2.0 * 3 = 6.0
    log1 = client.post(
        "/api/v1/food-logs",
        headers=headers,
        json={
            "food_item_id": idli["id"],
            "meal_category": "breakfast",
            "serving_quantity": 3.0,
        },
    )
    assert log1.status_code == 201
    log1_data = log1.json()
    assert log1_data["food_name"] == "Idli"
    assert log1_data["calories"] == 174.0
    assert log1_data["protein_g"] == 6.0
    assert log1_data["is_estimate"] is True

    # Add custom food and log it for snacks
    custom_food = client.post(
        "/api/v1/foods",
        headers=headers,
        json={
            "name": "Homemade Ragi Malt",
            "regional_category": "beverage",
            "serving_unit": "glass (250ml)",
            "serving_grams": 250,
            "calories_per_serving": 140,
            "protein_g": 4.2,
            "carbs_g": 26.0,
            "fat_g": 1.8,
            "dietary_tags": ["vegetarian", "vegan"],
            "allergen_flags": [],
        },
    )
    assert custom_food.status_code == 201
    custom_id = custom_food.json()["id"]

    log2 = client.post(
        "/api/v1/food-logs",
        headers=headers,
        json={
            "food_item_id": custom_id,
            "meal_category": "snacks",
            "serving_quantity": 1.0,
        },
    )
    assert log2.status_code == 201

    # Edit log1 serving_quantity from 3.0 to 4.0 -> calories should rescale to 232.0
    edit_res = client.put(
        f"/api/v1/food-logs/{log1_data['id']}",
        headers=headers,
        json={"serving_quantity": 4.0, "meal_category": "breakfast"},
    )
    assert edit_res.status_code == 200
    assert edit_res.json()["calories"] == 232.0
    assert edit_res.json()["protein_g"] == 8.0

    # Check today's diary summary (232 + 140 = 372 kcal)
    diary = client.get("/api/v1/food-logs", headers=headers)
    assert diary.status_code == 200
    diary_data = diary.json()
    assert diary_data["total_calories"] == 372.0
    assert diary_data["meal_calories"]["breakfast"] == 232.0
    assert diary_data["meal_calories"]["snacks"] == 140.0
    assert len(diary_data["entries"]) == 2

    # Verify Dashboard picks up real consumed totals
    dash = client.get("/api/v1/dashboard/summary", headers=headers).json()
    assert dash["daily_nutrition"]["calories_consumed"] == 372.0
    assert dash["daily_nutrition"]["protein_consumed_g"] == 12.2
    assert len(dash["recent_food_logs"]) == 2

    # Historical empty date query returns 0 entries cleanly
    old_diary = client.get("/api/v1/food-logs?log_date=2025-01-01", headers=headers).json()
    assert old_diary["entries"] == []
    assert old_diary["total_calories"] == 0.0

    # Delete log2 and verify remaining total
    del_res = client.delete(f"/api/v1/food-logs/{log2.json()['id']}", headers=headers)
    assert del_res.status_code == 204
    diary_after = client.get("/api/v1/food-logs", headers=headers).json()
    assert diary_after["total_calories"] == 232.0
