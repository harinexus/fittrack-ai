from datetime import UTC, datetime

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.models.user import User
from app.services.notification_service import evaluate_user_reminders


def _register_user(client: TestClient) -> tuple[dict[str, str], str]:
    email = "suresh@example.com"
    res = client.post(
        "/api/v1/auth/register",
        json={
            "email": email,
            "password": "StrongPassword123",
            "name": "Suresh Babu",
            "age": 25,
            "gender": "male",
            "height_cm": 173.0,
            "weight_kg": 72.0,
            "fitness_goal": "general_fitness",
            "activity_level": "moderate",
            "dietary_preference": "vegetarian",
            "allergies": [],
            "preferred_language": "en-IN",
        },
    )
    assert res.status_code == 201
    return {"Authorization": f"Bearer {res.json()['access_token']}"}, email


def test_notification_preferences_and_push_subscription(client: TestClient) -> None:
    headers, _ = _register_user(client)

    prefs = client.get("/api/v1/notifications/preferences", headers=headers)
    assert prefs.status_code == 200
    assert prefs.json()["water_interval_minutes"] == 120
    assert prefs.json()["has_push_subscription"] is False

    upd = client.put(
        "/api/v1/notifications/preferences",
        headers=headers,
        json={
            "water_interval_minutes": 90,
            "breakfast_time": "08:00",
            "quiet_hours_start": "22:30",
            "quiet_hours_end": "06:30",
        },
    )
    assert upd.status_code == 200
    assert upd.json()["water_interval_minutes"] == 90
    assert upd.json()["breakfast_time"] == "08:00"

    sub = client.post(
        "/api/v1/notifications/push-subscription",
        headers=headers,
        json={
            "endpoint": "https://push.example.com/sub/12345",
            "keys": {"p256dh": "testkey", "auth": "testauth"},
        },
    )
    assert sub.status_code == 200
    assert sub.json()["has_push_subscription"] is True
    assert sub.json()["browser_notifications_enabled"] is True


def test_reminder_evaluation_deduplication_quiet_hours_and_read_flow(
    client: TestClient,
    db_session: Session,
) -> None:
    headers, email = _register_user(client)

    # Quiet hours (23:30) must suppress reminders
    quiet_eval = client.post(
        "/api/v1/notifications/evaluate",
        headers=headers,
        json={"simulated_local_time": "23:30"},
    )
    assert quiet_eval.status_code == 200
    assert quiet_eval.json() == []

    # Lunch window (13:15) should emit Lunch meal reminder and Hydration reminder
    lunch_eval = client.post(
        "/api/v1/notifications/evaluate",
        headers=headers,
        json={"simulated_local_time": "13:15"},
    )
    assert lunch_eval.status_code == 200
    types = {item["type"] for item in lunch_eval.json()}
    assert "meal_reminder" in types
    assert "water_reminder" in types

    # Repeating evaluation in the same window must produce 0 duplicates
    dup_eval = client.post(
        "/api/v1/notifications/evaluate",
        headers=headers,
        json={"simulated_local_time": "13:20"},
    )
    assert dup_eval.status_code == 200
    assert dup_eval.json() == []

    # Evening evaluation (20:45) triggers dinner reminder, missed workout alert, and daily summary
    evening_eval = client.post(
        "/api/v1/notifications/evaluate",
        headers=headers,
        json={"simulated_local_time": "20:45"},
    )
    assert evening_eval.status_code == 200
    ev_types = {item["type"] for item in evening_eval.json()}
    assert "missed_workout" in ev_types
    assert "daily_summary" in ev_types

    # Verify weekly summary fires on Sunday evening
    user = db_session.query(User).filter(User.email == email).one()
    sunday_utc = datetime(2026, 12, 27, 14, 30, tzinfo=UTC)  # 20:00 IST on Sunday
    sunday_created = evaluate_user_reminders(db_session, user, now_utc=sunday_utc)
    assert any(n.type == "weekly_summary" for n in sunday_created)

    # Check list & mark single + read-all
    listed = client.get("/api/v1/notifications", headers=headers).json()
    assert listed["unread_count"] == len(listed["items"])
    assert listed["unread_count"] >= 4

    first_id = listed["items"][0]["id"]
    mark_one = client.patch(f"/api/v1/notifications/{first_id}/read", headers=headers)
    assert mark_one.status_code == 200
    assert mark_one.json()["is_read"] is True

    mark_all = client.patch("/api/v1/notifications/read-all", headers=headers)
    assert mark_all.status_code == 200
    after = client.get("/api/v1/notifications", headers=headers).json()
    assert after["unread_count"] == 0
