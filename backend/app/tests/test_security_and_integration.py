from fastapi.testclient import TestClient

from app.core.rate_limit import SlidingWindowRateLimiter, ai_rate_limiter


def _create_user(client: TestClient, email: str, name: str) -> dict[str, str]:
    res = client.post(
        "/api/v1/auth/register",
        json={
            "email": email,
            "password": "StrongPassword123",
            "name": name,
            "age": 23,
            "gender": "male",
            "height_cm": 172.0,
            "weight_kg": 68.0,
            "fitness_goal": "general_fitness",
            "activity_level": "moderate",
            "dietary_preference": "vegetarian",
            "allergies": ["peanuts"],
            "preferred_language": "en-IN",
        },
    )
    assert res.status_code == 201
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


def test_cross_user_data_isolation_across_all_modules(client: TestClient) -> None:
    ai_rate_limiter.reset()
    headers_a = _create_user(client, "usera@example.com", "User A")
    headers_b = _create_user(client, "userb@example.com", "User B")

    # User A creates workout session, food log, diet plan, water log, and notification
    workout_a = client.post(
        "/api/v1/workouts/sessions",
        headers=headers_a,
        json={"exercise_slug": "squat"},
    ).json()

    idli = next(
        f for f in client.get("/api/v1/foods?q=Idli", headers=headers_a).json() if f["name"] == "Idli"
    )
    food_log_a = client.post(
        "/api/v1/food-logs",
        headers=headers_a,
        json={"food_item_id": idli["id"], "meal_category": "breakfast", "serving_quantity": 2},
    ).json()

    plan_a = client.post(
        "/api/v1/diet-plans/generate",
        headers=headers_a,
        json={"regional_preference": "south_indian"},
    ).json()

    water_a = client.post("/api/v1/water", headers=headers_a, json={"amount_ml": 300}).json()

    eval_a = client.post(
        "/api/v1/notifications/evaluate",
        headers=headers_a,
        json={"simulated_local_time": "13:15"},
    ).json()
    assert len(eval_a) >= 1
    notif_id_a = eval_a[0]["id"]

    # User B must receive 404 when attempting to access, edit, or delete User A's records
    assert client.get(f"/api/v1/workouts/sessions/{workout_a['id']}", headers=headers_b).status_code == 404
    assert client.patch(
        f"/api/v1/workouts/sessions/{workout_a['id']}",
        headers=headers_b,
        json={"status": "completed", "duration_seconds": 60, "total_reps": 5, "avg_form_score": 80, "records": []},
    ).status_code == 404

    assert client.put(
        f"/api/v1/food-logs/{food_log_a['id']}",
        headers=headers_b,
        json={"serving_quantity": 5},
    ).status_code == 404
    assert client.delete(f"/api/v1/food-logs/{food_log_a['id']}", headers=headers_b).status_code == 404

    assert client.get(f"/api/v1/diet-plans/{plan_a['id']}", headers=headers_b).status_code == 404
    assert client.post(f"/api/v1/diet-plans/{plan_a['id']}/save", headers=headers_b).status_code == 404

    assert client.delete(f"/api/v1/water/{water_a['id']}", headers=headers_b).status_code == 404
    assert client.patch(f"/api/v1/notifications/{notif_id_a}/read", headers=headers_b).status_code == 404


def test_rate_limiter_blocks_excessive_requests() -> None:
    limiter = SlidingWindowRateLimiter(max_requests=2, window_seconds=60)
    limiter.check_or_raise("user:1")
    limiter.check_or_raise("user:1")
    try:
        limiter.check_or_raise("user:1")
        assert False, "Expected HTTP 429 on 3rd request"
    except Exception as exc:
        assert getattr(exc, "status_code", None) == 429
