from fastapi.testclient import TestClient


SAMPLE_REGISTER = {
    "email": "arjun@example.com",
    "password": "StrongPassword123",
    "name": "Arjun Kumar",
    "age": 22,
    "gender": "male",
    "height_cm": 175.0,
    "weight_kg": 72.0,
    "fitness_goal": "muscle_gain",
    "activity_level": "moderate",
    "dietary_preference": "vegetarian",
    "allergies": ["Peanuts", "peanuts", " Dairy "],
    "preferred_language": "ta-IN",
}


def test_health_check(client: TestClient) -> None:
    response = client.get("/api/v1/health")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "ok"
    assert data["database"] == "connected"


def test_register_login_and_me_flow(client: TestClient) -> None:
    reg_res = client.post("/api/v1/auth/register", json=SAMPLE_REGISTER)
    assert reg_res.status_code == 201
    reg_data = reg_res.json()
    assert reg_data["token_type"] == "bearer"
    assert reg_data["access_token"]
    assert reg_data["user"]["email"] == "arjun@example.com"
    assert reg_data["user"]["profile"]["name"] == "Arjun Kumar"
    assert reg_data["user"]["profile"]["allergies"] == ["peanuts", "dairy"]
    assert reg_data["user"]["active_goal"]["goal_type"] == "muscle_gain"
    assert reg_data["user"]["active_goal"]["daily_calorie_target"] >= 1500

    # Duplicate email must fail with 409
    dup_res = client.post("/api/v1/auth/register", json=SAMPLE_REGISTER)
    assert dup_res.status_code == 409

    # Unauthenticated /me must fail with 401
    unauth_res = client.get("/api/v1/auth/me")
    assert unauth_res.status_code == 401

    # Wrong password must fail with 401
    bad_login = client.post(
        "/api/v1/auth/login",
        json={"email": "arjun@example.com", "password": "WrongPassword!"},
    )
    assert bad_login.status_code == 401

    # Valid login + /me
    login_res = client.post(
        "/api/v1/auth/login",
        json={"email": "ARJUN@example.com", "password": "StrongPassword123"},
    )
    assert login_res.status_code == 200
    token = login_res.json()["access_token"]

    me_res = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert me_res.status_code == 200
    assert me_res.json()["profile"]["preferred_language"] == "ta-IN"


def test_password_update_flow(client: TestClient) -> None:
    reg_res = client.post("/api/v1/auth/register", json=SAMPLE_REGISTER)
    token = reg_res.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    bad_pw = client.put(
        "/api/v1/auth/password",
        headers=headers,
        json={"current_password": "IncorrectPassword", "new_password": "NewStrongPassword99"},
    )
    assert bad_pw.status_code == 400

    ok_pw = client.put(
        "/api/v1/auth/password",
        headers=headers,
        json={"current_password": "StrongPassword123", "new_password": "NewStrongPassword99"},
    )
    assert ok_pw.status_code == 200

    old_login = client.post(
        "/api/v1/auth/login",
        json={"email": "arjun@example.com", "password": "StrongPassword123"},
    )
    assert old_login.status_code == 401

    new_login = client.post(
        "/api/v1/auth/login",
        json={"email": "arjun@example.com", "password": "NewStrongPassword99"},
    )
    assert new_login.status_code == 200


def test_profile_goals_and_weight_logs(client: TestClient) -> None:
    reg_res = client.post("/api/v1/auth/register", json=SAMPLE_REGISTER)
    token = reg_res.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    # Initial weight log was created during registration
    weights_res = client.get("/api/v1/profile/weight-logs", headers=headers)
    assert weights_res.status_code == 200
    assert len(weights_res.json()) == 1
    assert weights_res.json()[0]["weight_kg"] == 72.0

    # Update profile weight and allergies
    upd_res = client.put(
        "/api/v1/profile",
        headers=headers,
        json={
            "weight_kg": 73.5,
            "dietary_preference": "eggetarian",
            "allergies": ["Shellfish"],
            "preferred_language": "hi-IN",
        },
    )
    assert upd_res.status_code == 200
    assert upd_res.json()["dietary_preference"] == "eggetarian"
    assert upd_res.json()["allergies"] == ["shellfish"]

    # Weight update should have appended a second weight log
    weights_res2 = client.get("/api/v1/profile/weight-logs", headers=headers)
    assert len(weights_res2.json()) == 2
    assert weights_res2.json()[0]["weight_kg"] == 73.5

    # Unsafe calorie target (< 1200) must be rejected by Pydantic validation (422)
    unsafe_goal = client.put(
        "/api/v1/profile/goals",
        headers=headers,
        json={
            "goal_type": "weight_loss",
            "daily_calorie_target": 700,
            "daily_protein_g": 80,
            "daily_carbs_g": 50,
            "daily_fat_g": 20,
            "daily_water_ml": 2500,
            "target_workouts_per_week": 4,
        },
    )
    assert unsafe_goal.status_code == 422

    # Recalculate and apply goal safely
    calc_res = client.post(
        "/api/v1/profile/goals/calculate",
        headers=headers,
        json={"goal_type": "weight_loss", "target_workouts_per_week": 5, "apply_immediately": True},
    )
    assert calc_res.status_code == 200
    calc_data = calc_res.json()
    assert calc_data["applied_goal"]["goal_type"] == "weight_loss"
    assert calc_data["applied_goal"]["target_workouts_per_week"] == 5
    assert calc_data["daily_calorie_target"] >= 1500
