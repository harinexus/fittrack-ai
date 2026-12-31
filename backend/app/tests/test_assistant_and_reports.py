from datetime import UTC, datetime, timedelta

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core.rate_limit import ai_rate_limiter
from app.models.food import FoodLog
from app.models.tracking import WaterLog
from app.models.user import User, WeightLog
from app.models.workout import Exercise, WorkoutSession
from app.services import gemini_service


def _register_user(client: TestClient) -> tuple[dict[str, str], str]:
    email = "vikram@example.com"
    res = client.post(
        "/api/v1/auth/register",
        json={
            "email": email,
            "password": "StrongPassword123",
            "name": "Vikram Raj",
            "age": 24,
            "gender": "male",
            "height_cm": 174.0,
            "weight_kg": 74.0,
            "fitness_goal": "weight_loss",
            "activity_level": "moderate",
            "dietary_preference": "vegetarian",
            "allergies": ["dairy"],
            "preferred_language": "ta-IN",
        },
    )
    assert res.status_code == 201
    return {"Authorization": f"Bearer {res.json()['access_token']}"}, email


def test_assistant_chat_and_food_alternatives(
    client: TestClient,
    monkeypatch,
) -> None:
    ai_rate_limiter.reset()
    headers, _ = _register_user(client)

    # Log 3 Idlis (58*3=174 kcal, 2*3=6g protein)
    idli = next(
        f for f in client.get("/api/v1/foods?q=Idli", headers=headers).json() if f["name"] == "Idli"
    )
    client.post(
        "/api/v1/food-logs",
        headers=headers,
        json={"food_item_id": idli["id"], "meal_category": "breakfast", "serving_quantity": 3.0},
    )

    # Complete a Squat workout (12 reps)
    sess = client.post("/api/v1/workouts/sessions", headers=headers, json={"exercise_slug": "squat"}).json()
    client.patch(
        f"/api/v1/workouts/sessions/{sess['id']}",
        headers=headers,
        json={
            "status": "completed",
            "duration_seconds": 300,
            "total_reps": 12,
            "avg_form_score": 93.0,
            "records": [],
        },
    )

    # Deterministic fallback grounded in real DB data
    prot_chat = client.post(
        "/api/v1/assistant/chat",
        headers=headers,
        json={"message": "How much protein have I consumed?"},
    )
    assert prot_chat.status_code == 200
    assert "6.0g" in prot_chat.json()["reply"]
    assert prot_chat.json()["source"] == "deterministic_fallback"

    week_chat = client.post(
        "/api/v1/assistant/chat",
        headers=headers,
        json={"message": "Summarise my workout this week."},
    )
    assert week_chat.status_code == 200
    assert "12 total repetitions" in week_chat.json()["reply"]

    # Food swap: Parotta alternatives must exclude dairy (Curd Rice / Paneer)
    swap_res = client.post(
        "/api/v1/assistant/food-alternatives",
        headers=headers,
        json={"food_name": "Parotta", "preference_note": "Lower calorie flatbread"},
    )
    assert swap_res.status_code == 200
    swap_data = swap_res.json()
    assert "Parotta" in swap_data["original_food"]["name"]
    alt_names = [a["alternative"]["name"] for a in swap_data["alternatives"]]
    assert "Curd Rice" not in alt_names
    assert "Paneer Bhurji / Grilled Paneer" not in alt_names
    assert any(a["calorie_difference"] < 0 for a in swap_data["alternatives"])

    # Mocked Gemini grounded response
    monkeypatch.setattr(
        gemini_service,
        "answer_fitness_question",
        lambda **kwargs: "You logged 6.0g protein today and completed 12 squat reps this week.",
    )
    gem_chat = client.post(
        "/api/v1/assistant/chat",
        headers=headers,
        json={"message": "Am I following my selected fitness goal?"},
    )
    assert gem_chat.status_code == 200
    assert gem_chat.json()["source"] == "gemini_grounded"


def test_reports_correlation_and_weekly_snapshot(
    client: TestClient,
    db_session: Session,
) -> None:
    ai_rate_limiter.reset()
    headers, email = _register_user(client)
    user = db_session.query(User).filter(User.email == email).one()

    # With <5 logged days, correlation must not fabricate r
    sparse_corr = client.get("/api/v1/reports/correlation?days=14", headers=headers)
    assert sparse_corr.status_code == 200
    assert sparse_corr.json()["insights"][0]["correlation_r"] is None

    # Populate 6 distinct days of food, workouts, water, and declining weight
    client.get("/api/v1/exercises", headers=headers)
    squat = db_session.query(Exercise).filter(Exercise.slug == "squat").one()
    now = datetime.now(UTC)
    for offset in range(6):
        day_dt = now - timedelta(days=5 - offset)
        db_session.add(
            FoodLog(
                user_id=user.id,
                food_name="Idli & Sambar",
                meal_category="breakfast",
                serving_quantity=1.0,
                serving_unit="meal",
                calories=1700.0 + offset * 40.0,
                protein_g=60.0 + offset * 8.0,
                carbs_g=210.0,
                fat_g=45.0,
                logged_at=day_dt,
            )
        )
        db_session.add(
            WorkoutSession(
                user_id=user.id,
                exercise_id=squat.id,
                status="completed",
                started_at=day_dt,
                ended_at=day_dt + timedelta(minutes=10 + offset * 2),
                duration_seconds=(10 + offset * 2) * 60,
                total_reps=15 + offset * 3,
                avg_form_score=90.0,
                estimated_calories=65.0 + offset * 5.0,
            )
        )
        db_session.add(
            WaterLog(
                user_id=user.id,
                amount_ml=2200 + offset * 100,
                logged_at=day_dt,
            )
        )
        db_session.add(
            WeightLog(
                user_id=user.id,
                weight_kg=74.0 - offset * 0.2,
                recorded_at=day_dt,
            )
        )
    db_session.commit()

    overview_res = client.get("/api/v1/reports/overview?days=14", headers=headers)
    assert overview_res.status_code == 200
    ov = overview_res.json()
    assert ov["total_workouts"] == 6
    assert ov["correlation"]["logged_food_days"] == 6
    assert ov["correlation"]["weight_change_kg"] == -1.0
    assert ov["correlation"]["weight_trend_slope_kg_per_checkin"] < 0
    assert ov["correlation"]["insights"][0]["correlation_r"] is not None
    assert "causation" in ov["correlation"]["causation_disclaimer"].lower()

    weekly_res = client.post("/api/v1/reports/weekly/generate", headers=headers)
    assert weekly_res.status_code == 200
    wk = weekly_res.json()
    assert wk["workouts_completed"] >= 1
    assert wk["generation_source"] == "deterministic_fallback"

    hist_res = client.get("/api/v1/reports/weekly", headers=headers)
    assert hist_res.status_code == 200
    assert len(hist_res.json()) == 1
