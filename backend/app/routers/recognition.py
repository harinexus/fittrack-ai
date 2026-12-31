from fastapi import APIRouter, Depends, File, UploadFile
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import get_current_user
from app.models.user import User
from app.schemas.recognition import FoodRecognitionResponse
from app.services.food_recognition_service import analyze_food_image

router = APIRouter(prefix="/food-recognition", tags=["Food Recognition"])


@router.post("/analyze", response_model=FoodRecognitionResponse)
async def analyze_meal_photo(
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> FoodRecognitionResponse:
    """Analyze an uploaded/captured food image and return candidate DB matches for confirmation."""
    return await analyze_food_image(db, current_user, file)
