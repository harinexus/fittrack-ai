import cv2
from fastapi.testclient import TestClient
import numpy as np

from app.core.rate_limit import ai_rate_limiter
from app.services import gemini_service
from app.services.gemini_service import (
    GeminiFoodPrediction,
    GeminiFoodRecognitionOutput,
)


def _register_user(client: TestClient) -> dict[str, str]:
    res = client.post(
        "/api/v1/auth/register",
        json={
            "email": "ananya@example.com",
            "password": "StrongPassword123",
            "name": "Ananya Iyer",
            "age": 22,
            "gender": "female",
            "height_cm": 161.0,
            "weight_kg": 55.0,
            "fitness_goal": "general_fitness",
            "activity_level": "moderate",
            "dietary_preference": "vegetarian",
            "allergies": [],
            "preferred_language": "ta-IN",
        },
    )
    assert res.status_code == 201
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


def _make_sample_jpeg(width: int = 320, height: int = 240) -> bytes:
    img = np.full((height, width, 3), 140, dtype=np.uint8)
    cv2.circle(img, (width // 2, height // 2), 60, (235, 235, 235), -1)
    ok, encoded = cv2.imencode(".jpg", img)
    assert ok
    return encoded.tobytes()


def test_food_recognition_rejects_invalid_and_empty_uploads(client: TestClient) -> None:
    ai_rate_limiter.reset()
    headers = _register_user(client)

    bad_mime = client.post(
        "/api/v1/food-recognition/analyze",
        headers=headers,
        files={"file": ("notes.txt", b"not an image", "text/plain")},
    )
    assert bad_mime.status_code == 400

    corrupt_img = client.post(
        "/api/v1/food-recognition/analyze",
        headers=headers,
        files={"file": ("broken.jpg", b"not-valid-jpeg-bytes", "image/jpeg")},
    )
    assert corrupt_img.status_code == 400


def test_food_recognition_honest_fallback_and_gemini_vision_confirmation(
    client: TestClient,
    monkeypatch,
) -> None:
    ai_rate_limiter.reset()
    headers = _register_user(client)
    jpeg_bytes = _make_sample_jpeg()

    # Without GEMINI_API_KEY, must honestly report manual_selection_required (never fake CNN accuracy)
    fallback_res = client.post(
        "/api/v1/food-recognition/analyze",
        headers=headers,
        files={"file": ("idli_plate.jpg", jpeg_bytes, "image/jpeg")},
    )
    assert fallback_res.status_code == 200
    fb = fallback_res.json()
    assert fb["analysis_source"] == "manual_selection_required"
    assert fb["vision_available"] is False
    assert fb["quality"]["width"] == 320
    assert fb["quality"]["height"] == 240
    assert any(c["predicted_name"] == "Idli" for c in fb["candidates"])

    # With mocked Gemini Vision returning Masala Dosa, matches DB food item & returns disclaimer
    mock_vision = GeminiFoodRecognitionOutput(
        primary_dish="Masala Dosa",
        portion_observation="Appears to be one medium crisp dosa; exact ghee/oil cannot be measured visually.",
        candidates=[
            GeminiFoodPrediction(
                dish_name="Masala Dosa",
                confidence_note="Visual match for folded golden crepe with potato filling.",
            ),
            GeminiFoodPrediction(
                dish_name="Plain Dosa",
                confidence_note="Alternative if no potato masala filling is inside.",
            ),
        ],
    )
    monkeypatch.setattr(
        gemini_service,
        "identify_food_from_image",
        lambda **kwargs: mock_vision,
    )

    vision_res = client.post(
        "/api/v1/food-recognition/analyze",
        headers=headers,
        files={"file": ("meal.jpg", jpeg_bytes, "image/jpeg")},
    )
    assert vision_res.status_code == 200
    vd = vision_res.json()
    assert vd["analysis_source"] == "gemini_vision"
    assert vd["vision_available"] is True
    assert vd["predicted_label"] == "Masala Dosa"
    assert vd["candidates"][0]["matched_food"]["name"] == "Masala Dosa"

    # Confirm prediction and save to food diary as image_assisted estimate
    matched_id = vd["candidates"][0]["matched_food"]["id"]
    save_res = client.post(
        "/api/v1/food-logs",
        headers=headers,
        json={
            "food_item_id": matched_id,
            "meal_category": "breakfast",
            "serving_quantity": 1.0,
            "input_method": "image_assisted",
            "is_estimate": True,
        },
    )
    assert save_res.status_code == 201
    assert save_res.json()["input_method"] == "image_assisted"
    assert save_res.json()["calories"] == 315.0
