from fastapi.testclient import TestClient


def test_dashboard_summary_requires_auth(client: TestClient) -> None:
    response = client.get("/api/v1/dashboard/summary")
    assert response.status_code == 401


def test_dashboard_summary_returns_real_user_and_bmi(client: TestClient) -> None:
    reg_res = client.post(
        "/api/v1/auth/register",
        json={
            "email": "kavya@example.com",
            "password": "StrongPassword123",
            "name": "Kavya Nair",
            "age": 23,
            "gender": "female",
            "height_cm": 160.0,
            "weight_kg": 58.0,
            "fitness_goal": "general_fitness",
            "activity_level": "moderate",
            "dietary_preference": "vegetarian",
            "allergies": ["peanuts"],
            "preferred_language": "ml-IN",
        },
    )
    assert reg_res.status_code == 201
    token = reg_res.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    summary_res = client.get("/api/v1/dashboard/summary", headers=headers)
    assert summary_res.status_code == 200
    data = summary_res.json()

    assert data["profile"]["name"] == "Kavya Nair"
    assert data["profile"]["preferred_language"] == "ml-IN"
    assert data["bmi_summary"]["bmi"] == 22.7
    assert data["bmi_summary"]["category"] == "Normal weight"
    assert data["daily_nutrition"]["calories_consumed"] == 0.0
    assert data["daily_nutrition"]["exercise_calories_burned"] == 0.0
    assert data["daily_nutrition"]["calorie_target"] == data["active_goal"]["daily_calorie_target"]
    assert len(data["weight_history"]) == 1
    assert data["weight_history"][0]["weight_kg"] == 58.0
    assert data["recent_workouts"] == []
    assert data["recent_food_logs"] == []
    assert data["modules"]["dashboard"] is True
    assert data["modules"]["workout_tracker"] is True
    assert data["modules"]["food_diary"] is True
    assert data["modules"]["diet_planner"] is True
    assert data["modules"]["calorie_and_water_tracker"] is True
    assert data["modules"]["notifications"] is True
    assert data["modules"]["food_recognition"] is True
    assert data["modules"]["ai_assistant_and_reports"] is True

    # Log a second weight entry and verify dashboard reflects it
    client.post("/api/v1/profile/weight-logs", headers=headers, json={"weight_kg": 57.4})
    summary_res2 = client.get("/api/v1/dashboard/summary", headers=headers)
    assert summary_res2.status_code == 200
    history = summary_res2.json()["weight_history"]
    assert [entry["weight_kg"] for entry in history] == [58.0, 57.4]
