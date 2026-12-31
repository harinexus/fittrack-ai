import math

from fastapi.testclient import TestClient

from app.services.nutrition_math import estimate_exercise_calories
from app.services.pose_analysis import (
    LEFT_ANKLE,
    LEFT_ELBOW,
    LEFT_HIP,
    LEFT_KNEE,
    LEFT_SHOULDER,
    LEFT_WRIST,
    LandmarkPoint,
    PushupAnalyzer,
    SquatAnalyzer,
    calculate_angle_2d,
)


def _blank_landmarks(visibility: float = 0.95) -> list[LandmarkPoint]:
    return [LandmarkPoint(x=0.5, y=0.5, z=0.0, visibility=visibility) for _ in range(33)]


def _squat_frame(knee_angle_deg: float, torso_lean_deg: float = 10.0, visibility: float = 0.95) -> list[LandmarkPoint]:
    """Construct synthetic 2D landmarks producing the requested knee and torso angles."""
    pts = _blank_landmarks(visibility=visibility)
    knee = LandmarkPoint(x=0.5, y=0.6, visibility=visibility)
    ankle = LandmarkPoint(x=0.5, y=0.9, visibility=visibility)

    # Hip relative to knee at desired interior angle with vertical shin (knee -> ankle is straight down)
    # Shin vector = (0, +0.3). Hip vector from knee at angle theta from (0, +1):
    rad = math.radians(knee_angle_deg)
    hip_x = knee.x - 0.3 * math.sin(rad)
    hip_y = knee.y + 0.3 * math.cos(rad)
    hip = LandmarkPoint(x=hip_x, y=hip_y, visibility=visibility)

    lean_rad = math.radians(torso_lean_deg)
    shoulder_x = hip.x - 0.3 * math.sin(lean_rad)
    shoulder_y = hip.y - 0.3 * math.cos(lean_rad)
    shoulder = LandmarkPoint(x=shoulder_x, y=shoulder_y, visibility=visibility)

    pts[LEFT_SHOULDER] = shoulder
    pts[LEFT_HIP] = hip
    pts[LEFT_KNEE] = knee
    pts[LEFT_ANKLE] = ankle
    return pts


def _pushup_frame(
    elbow_angle_deg: float,
    body_line_angle_deg: float = 175.0,
    visibility: float = 0.95,
) -> list[LandmarkPoint]:
    """Construct synthetic 2D landmarks producing the requested elbow and body-line angles."""
    pts = _blank_landmarks(visibility=visibility)
    elbow = LandmarkPoint(x=0.35, y=0.6, visibility=visibility)
    wrist = LandmarkPoint(x=0.35, y=0.85, visibility=visibility)

    rad = math.radians(elbow_angle_deg)
    shoulder = LandmarkPoint(
        x=elbow.x + 0.25 * math.sin(rad),
        y=elbow.y + 0.25 * math.cos(rad),
        visibility=visibility,
    )
    hip = LandmarkPoint(x=shoulder.x + 0.3, y=shoulder.y + 0.05, visibility=visibility)

    # Place ankle relative to hip to match body_line_angle_deg
    sh_vec_x = shoulder.x - hip.x
    sh_vec_y = shoulder.y - hip.y
    sh_ang = math.atan2(sh_vec_y, sh_vec_x)
    ank_ang = sh_ang - math.radians(body_line_angle_deg)
    ankle = LandmarkPoint(
        x=hip.x + 0.3 * math.cos(ank_ang),
        y=hip.y + 0.3 * math.sin(ank_ang),
        visibility=visibility,
    )

    pts[LEFT_SHOULDER] = shoulder
    pts[LEFT_ELBOW] = elbow
    pts[LEFT_WRIST] = wrist
    pts[LEFT_HIP] = hip
    pts[LEFT_ANKLE] = ankle
    return pts


def test_geometry_and_met_calories() -> None:
    right_angle = calculate_angle_2d(
        LandmarkPoint(0.0, 1.0),
        LandmarkPoint(0.0, 0.0),
        LandmarkPoint(1.0, 0.0),
    )
    assert round(right_angle) == 90

    # MET 5.0 * 3.5 * 70 / 200 * 10 min = 61.25 -> 61.2 or 61.3
    cals = estimate_exercise_calories(met_value=5.0, weight_kg=70.0, duration_seconds=600)
    assert cals == 61.2


def test_squat_rep_counting_incomplete_rejection_and_form() -> None:
    analyzer = SquatAnalyzer()

    # Incomplete squat (goes down only to ~125 deg then back to 172 deg) -> 0 reps
    for angle in [172, 150, 130, 125, 135, 168, 175]:
        res = analyzer.process_landmarks(_squat_frame(angle))
    assert analyzer.rep_count == 0
    assert res.feedback_code in ("go_lower", "good_posture")

    # Complete squat down to 85 deg with good posture -> 1 rep
    for angle in [172, 150, 120, 95, 85, 85, 115, 150, 172, 174, 175]:
        analyzer.process_landmarks(_squat_frame(angle, torso_lean_deg=12.0))
    assert analyzer.rep_count == 1
    assert analyzer.completed_reps[0].form_score == 100.0
    assert analyzer.completed_reps[0].feedback_code == "good_posture"

    # Complete squat with excessive forward lean (60 deg) -> counts rep with form penalty
    for angle in [172, 145, 110, 88, 85, 85, 120, 168, 174, 175]:
        analyzer.process_landmarks(_squat_frame(angle, torso_lean_deg=60.0))
    assert analyzer.rep_count == 2
    assert analyzer.completed_reps[1].form_score < 85.0
    assert analyzer.completed_reps[1].feedback_code == "keep_back_straight"

    # Low visibility frame should pause gracefully without crashing
    low_vis = analyzer.process_landmarks(_squat_frame(90, visibility=0.2))
    assert low_vis.body_visible is False
    assert low_vis.feedback_code == "low_visibility"


def test_pushup_rep_counting_and_alignment() -> None:
    analyzer = PushupAnalyzer()

    # Half push-up -> should not count
    for angle in [170, 140, 120, 145, 172, 175]:
        analyzer.process_landmarks(_pushup_frame(angle))
    assert analyzer.rep_count == 0

    # Valid push-up -> 1 rep
    for angle in [172, 145, 115, 85, 85, 120, 165, 172, 175]:
        analyzer.process_landmarks(_pushup_frame(angle, body_line_angle_deg=172.0))
    assert analyzer.rep_count == 1
    assert analyzer.completed_reps[0].form_score == 100.0

    # Poor hip alignment (135 deg) -> form penalty
    for angle in [172, 140, 105, 88, 85, 85, 130, 168, 172, 175]:
        analyzer.process_landmarks(_pushup_frame(angle, body_line_angle_deg=135.0))
    assert analyzer.rep_count == 2
    assert analyzer.completed_reps[1].feedback_code == "maintain_alignment"
    assert analyzer.completed_reps[1].form_score < 85.0


def test_workout_session_lifecycle_and_dashboard_integration(client: TestClient) -> None:
    reg_res = client.post(
        "/api/v1/auth/register",
        json={
            "email": "ravi@example.com",
            "password": "StrongPassword123",
            "name": "Ravi Teja",
            "age": 21,
            "gender": "male",
            "height_cm": 176.0,
            "weight_kg": 70.0,
            "fitness_goal": "general_fitness",
            "activity_level": "moderate",
            "dietary_preference": "non_vegetarian",
            "allergies": [],
            "preferred_language": "te-IN",
        },
    )
    assert reg_res.status_code == 201
    headers = {"Authorization": f"Bearer {reg_res.json()['access_token']}"}

    # Exercises seeded
    ex_res = client.get("/api/v1/exercises", headers=headers)
    assert ex_res.status_code == 200
    slugs = [item["slug"] for item in ex_res.json()]
    assert "squat" in slugs
    assert "pushup" in slugs

    # Start squat session
    start_res = client.post(
        "/api/v1/workouts/sessions",
        headers=headers,
        json={"exercise_slug": "squat", "notes": "Evening leg session"},
    )
    assert start_res.status_code == 201
    session_id = start_res.json()["id"]
    assert start_res.json()["status"] == "in_progress"

    # Pause session
    pause_res = client.patch(
        f"/api/v1/workouts/sessions/{session_id}",
        headers=headers,
        json={
            "status": "paused",
            "duration_seconds": 120,
            "total_reps": 5,
            "avg_form_score": 92.0,
            "records": [],
        },
    )
    assert pause_res.status_code == 200
    assert pause_res.json()["status"] == "paused"

    # Complete session (10 min = 600s -> MET 5.0 * 3.5 * 70 / 200 * 10 = 61.2 kcal)
    done_res = client.patch(
        f"/api/v1/workouts/sessions/{session_id}",
        headers=headers,
        json={
            "status": "completed",
            "duration_seconds": 600,
            "total_reps": 15,
            "avg_form_score": 91.5,
            "records": [
                {
                    "rep_number": 1,
                    "min_angle": 86.0,
                    "max_angle": 170.0,
                    "form_score": 96.0,
                    "feedback_code": "good_posture",
                    "feedback_message": "Good posture.",
                },
                {
                    "rep_number": 2,
                    "min_angle": 89.0,
                    "max_angle": 168.0,
                    "form_score": 87.0,
                    "feedback_code": "keep_back_straight",
                    "feedback_message": "Keep your back straight.",
                },
            ],
        },
    )
    assert done_res.status_code == 200
    done_data = done_res.json()
    assert done_data["status"] == "completed"
    assert done_data["estimated_calories"] == 61.2
    assert len(done_data["records"]) == 2

    # History & detail endpoints
    hist_res = client.get("/api/v1/workouts/sessions", headers=headers)
    assert hist_res.status_code == 200
    assert len(hist_res.json()) == 1

    detail_res = client.get(f"/api/v1/workouts/sessions/{session_id}", headers=headers)
    assert detail_res.status_code == 200
    assert len(detail_res.json()["records"]) == 2

    # Dashboard reflects completed workout
    dash_res = client.get("/api/v1/dashboard/summary", headers=headers)
    assert dash_res.status_code == 200
    dash = dash_res.json()
    assert dash["daily_nutrition"]["exercise_calories_burned"] == 61.2
    assert dash["weekly_activity"]["workouts_completed"] == 1
    assert dash["weekly_activity"]["total_reps"] == 15
    assert dash["weekly_activity"]["total_workout_minutes"] == 10
    assert len(dash["recent_workouts"]) == 1
