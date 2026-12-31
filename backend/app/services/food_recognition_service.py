from difflib import SequenceMatcher
from pathlib import Path

import cv2
from fastapi import HTTPException, UploadFile, status
import numpy as np
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.core.rate_limit import ai_rate_limiter
from app.models.food import FoodItem
from app.models.user import User
from app.schemas.food import FoodItemResponse
from app.schemas.recognition import (
    FoodRecognitionCandidate,
    FoodRecognitionResponse,
    ImageQualityInfo,
)
from app.services import gemini_service
from app.services.food_service import _to_food_item_response, ensure_foods_seeded

ALLOWED_MIME_TYPES = {"image/jpeg", "image/jpg", "image/png", "image/webp"}
MAX_IMAGE_BYTES = 8 * 1024 * 1024  # 8 MB


def _preprocess_and_check_image(raw_bytes: bytes) -> tuple[bytes, ImageQualityInfo]:
    """Decode uploaded image with OpenCV, assess quality, and normalize max dimension."""
    if not raw_bytes:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded image file is empty.",
        )
    if len(raw_bytes) > MAX_IMAGE_BYTES:
        raise HTTPException(
            status_code=413,
            detail="Image size exceeds 8 MB limit.",
        )

    np_buffer = np.frombuffer(raw_bytes, dtype=np.uint8)
    image = cv2.imdecode(np_buffer, cv2.IMREAD_COLOR)
    if image is None or image.size == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Could not decode image. Please upload a valid JPEG, PNG, or WebP photo.",
        )

    height, width = image.shape[:2]
    gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
    mean_brightness = round(float(np.mean(gray)), 1)
    sharpness_score = round(float(cv2.Laplacian(gray, cv2.CV_64F).var()), 1)

    warnings: list[str] = []
    if mean_brightness < 35.0:
        warnings.append("Image looks quite dark; brighter lighting improves recognition.")
    if sharpness_score < 25.0:
        warnings.append("Image appears slightly blurry; consider taking a clearer photo.")
    if min(width, height) < 120:
        warnings.append("Low image resolution detected.")

    max_dim = max(width, height)
    processed = image
    if max_dim > 1024:
        scale = 1024.0 / max_dim
        processed = cv2.resize(
            image,
            (max(1, int(width * scale)), max(1, int(height * scale))),
            interpolation=cv2.INTER_AREA,
        )

    ok, encoded = cv2.imencode(".jpg", processed, [int(cv2.IMWRITE_JPEG_QUALITY), 88])
    if not ok:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Failed to encode uploaded image.",
        )

    quality = ImageQualityInfo(
        width=int(width),
        height=int(height),
        mean_brightness=mean_brightness,
        sharpness_score=sharpness_score,
        warnings=warnings,
    )
    return encoded.tobytes(), quality


def _match_catalog_food(
    predicted_name: str,
    foods: list[FoodItem],
) -> tuple[FoodItemResponse | None, float]:
    query = predicted_name.strip().lower()
    if not query or not foods:
        return None, 0.0

    best_item: FoodItem | None = None
    best_score = 0.0
    query_tokens = set(query.replace("(", " ").replace(")", " ").split())

    for item in foods:
        candidate_name = item.name.lower()
        if query == candidate_name:
            return _to_food_item_response(item), 1.0
        if query in candidate_name or candidate_name in query:
            score = 0.9
        else:
            cand_tokens = set(candidate_name.replace("(", " ").replace(")", " ").split())
            overlap = len(query_tokens & cand_tokens)
            seq_ratio = SequenceMatcher(None, query, candidate_name).ratio()
            score = max(seq_ratio, 0.45 + 0.2 * overlap if overlap > 0 else seq_ratio)

        if score > best_score:
            best_score = score
            best_item = item

    if best_item is not None and best_score >= 0.42:
        return _to_food_item_response(best_item), round(best_score, 2)
    return None, 0.0


async def analyze_food_image(
    db: Session,
    user: User,
    file: UploadFile,
) -> FoodRecognitionResponse:
    """Validate uploaded meal image and identify candidate foods for user confirmation."""
    ai_rate_limiter.check_or_raise(f"vision:{user.id}")

    if file.content_type and file.content_type.lower() not in ALLOWED_MIME_TYPES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unsupported image format. Upload JPEG, PNG, or WebP.",
        )

    raw_bytes = await file.read()
    processed_jpeg, quality = _preprocess_and_check_image(raw_bytes)

    ensure_foods_seeded(db)
    catalog = (
        db.query(FoodItem)
        .filter(
            or_(
                FoodItem.created_by_user_id.is_(None),
                FoodItem.created_by_user_id == user.id,
            )
        )
        .order_by(FoodItem.id.asc())
        .all()
    )
    catalog_names = [item.name for item in catalog]

    vision_output = gemini_service.identify_food_from_image(
        image_bytes=processed_jpeg,
        mime_type="image/jpeg",
        catalog_names=catalog_names,
    )

    estimate_disclaimer = (
        "Photographs alone cannot measure exact portion weights, cooking oil, or calories. "
        "Please confirm or correct the food item and enter your serving quantity before saving."
    )

    if vision_output is not None:
        candidates: list[FoodRecognitionCandidate] = []
        seen_names: set[str] = set()
        for pred in vision_output.candidates:
            key = pred.dish_name.strip().lower()
            if key in seen_names:
                continue
            seen_names.add(key)
            matched, score = _match_catalog_food(pred.dish_name, catalog)
            candidates.append(
                FoodRecognitionCandidate(
                    predicted_name=pred.dish_name,
                    confidence_note=pred.confidence_note,
                    matched_food=matched,
                    match_score=score,
                )
            )

        return FoodRecognitionResponse(
            analysis_source="gemini_vision",
            vision_available=True,
            predicted_label=vision_output.primary_dish,
            message=vision_output.portion_observation,
            quality=quality,
            candidates=candidates,
            estimate_disclaimer=estimate_disclaimer,
        )

    filename_stem = Path(file.filename or "").stem.replace("_", " ").replace("-", " ")
    hint_match, hint_score = _match_catalog_food(filename_stem, catalog)
    fallback_candidates: list[FoodRecognitionCandidate] = []
    if hint_match is not None and hint_score >= 0.55:
        fallback_candidates.append(
            FoodRecognitionCandidate(
                predicted_name=hint_match.name,
                confidence_note="Matched from uploaded filename hint (please confirm visually).",
                matched_food=hint_match,
                match_score=hint_score,
            )
        )

    for staple in catalog[:5]:
        if any(c.matched_food and c.matched_food.id == staple.id for c in fallback_candidates):
            continue
        fallback_candidates.append(
            FoodRecognitionCandidate(
                predicted_name=staple.name,
                confidence_note="Quick-select staple from nutrition catalog (Gemini Vision unconfigured).",
                matched_food=_to_food_item_response(staple),
                match_score=0.0,
            )
        )

    return FoodRecognitionResponse(
        analysis_source="manual_selection_required",
        vision_available=False,
        predicted_label=hint_match.name if (hint_match and hint_score >= 0.55) else None,
        message=(
            "Image validated successfully, but automated Gemini Vision is unavailable "
            "(configure GEMINI_API_KEY in backend/.env to enable vision predictions). "
            "Select or search the food item below to confirm and log."
        ),
        quality=quality,
        candidates=fallback_candidates,
        estimate_disclaimer=estimate_disclaimer,
    )
