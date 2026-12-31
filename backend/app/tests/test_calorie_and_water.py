from fastapi.testclient import TestClient


def _register_user(client: TestClient) -> dict[str, str]:
    res = client.post(
        "/api/v1/auth/register",
        json={
            "email": "karthik@example.com",
            "password": "StrongPassword123",
            "name": "Karthik Subramanian",
            "age": 23,
            "gender": "male",
            "height_cm": 175.0,
            "weight_kg": 70.0,
            "fitness_goal": "weight_maintenance",
            "activity_level": "moderate",
            "dietary_preference": "vegetarian",
            "allergies": [],
            "preferred_language": "ta-IN",
        },
    )
    assert res.status_code == 201
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


def test_water_tracker_logging_goal_and_history(client: TestClient) -> None:
    headers = _register_user(client)

    # Update daily water goal to 3000 ml
    goal_res = client.put(
        "/api/v1/water/goal",
        headers=headers,
        json={"daily_water_ml": 3000},
    )
    assert goal_res.status_code == 200
    assert goal_res.json()["daily_water_ml"] == 3000

    # Add two water logs (250 ml + 500 ml = 750 ml)
    w1 = client.post("/api/v1/water", headers=headers, json={"amount_ml": 250})
    w2 = client.post("/api/v1/water", headers=headers, json={"amount_ml": 500})
    assert w1.status_code == 201
    assert w2.status_code == 201

    daily = client.get("/api/v1/water/daily", headers=headers)
    assert daily.status_code == 200
    d_data = daily.json()
    assert d_data["total_consumed_ml"] == 750
    assert d_data["remaining_ml"] == 2250
    assert d_data["completion_percent"] == 25.0
    assert len(d_data["entries"]) == 2

    # 7-day history contains 7 entries with today's 750 ml
    hist = client.get("/api/v1/water/history?days=7", headers=headers)
    assert hist.status_code == 200
    assert len(hist.json()) == 7
    assert hist.json()[-1]["total_ml"] == 750

    # Delete first entry -> remaining water consumed becomes 500 ml
    del_res = client.delete(f"/api/v1/water/{w1.json()['id']}", headers=headers)
    assert del_res.status_code == 204
    daily_after = client.get("/api/v1/water/daily", headers=headers).json()
    assert daily_after["total_consumed_ml"] == 500

    # Dashboard reflects 500 ml hydration
    dash = client.get("/api/v1/dashboard/summary", headers=headers).json()
    assert dash["daily_nutrition"]["water_consumed_ml"] == 500


def test_calorie_tracker_separates_food_intake_from_exercise_burn(
    client: TestClient,
) -> None:
    headers = _register_user(client)

    # Log 2 Plain Dosas (168 * 2 = 336 kcal)
    foods = client.get("/api/v1/foods?q=Plain%20Dosa", headers=headers).json()
    dosa = next(f for f in foods if f["name"] == "Plain Dosa")
    client.post(
        "/api/v1/food-logs",
        headers=headers,
        json={
            "food_item_id": dosa["id"],
            "meal_category": "breakfast",
            "serving_quantity": 2.0,
        },
    )

    # Complete a 10-min Squat session -> MET 5.0 * 3.5 * 70 / 200 * 10 = 61.2 kcal
    session = client.post(
        "/api/v1/workouts/sessions",
        headers=headers,
        json={"exercise_slug": "squat"},
    ).json()
    client.patch(
        f"/api/v1/workouts/sessions/{session['id']}",
        headers=headers,
        json={
            "status": "completed",
            "duration_seconds": 600,
            "total_reps": 20,
            "avg_form_score": 94.0,
            "records": [],
        },
    )

    # Add 400 ml water
    client.post("/api/v1/water", headers=headers, json={"amount_ml": 400})

    nut_res = client.get("/api/v1/nutrition/daily", headers=headers)
    assert nut_res.status_code == 200
    nut = nut_res.json()
    assert nut["calories_consumed"] == 336.0
    assert nut["exercise_calories_burned"] == 61.2
    # Remaining calories is strictly calorie_target - calories_consumed (exercise kept separate!)
    assert nut["remaining_calories"] == round(nut["calorie_target"] - 336.0, 1)
    assert nut["water_consumed_ml"] == 400
    assert nut["meal_breakdown"]["breakfast"] == 336.0

    range_res = client.get("/api/v1/nutrition/range?days=7", headers=headers)
    assert range_res.status_code == 200
    points = range_res.json()
    assert len(points) == 7
    assert points[-1]["calories_consumed"] == 336.0
    assert points[-1]["exercise_calories_burned"] == 61.2
    assert points[-1]["water_ml"] == 400
