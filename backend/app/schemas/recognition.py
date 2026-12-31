from pydantic import BaseModel

from app.schemas.food import FoodItemResponse


class FoodRecognitionCandidate(BaseModel):
    predicted_name: str
    confidence_note: str
    matched_food: FoodItemResponse | None = None
    match_score: float = 0.0


class ImageQualityInfo(BaseModel):
    width: int
    height: int
    mean_brightness: float
    sharpness_score: float
    warnings: list[str]


class FoodRecognitionResponse(BaseModel):
    analysis_source: str  # "gemini_vision" | "manual_selection_required"
    vision_available: bool
    predicted_label: str | None
    message: str
    quality: ImageQualityInfo
    candidates: list[FoodRecognitionCandidate]
    estimate_disclaimer: str
