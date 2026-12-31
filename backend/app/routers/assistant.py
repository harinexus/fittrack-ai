from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import get_current_user
from app.models.user import User
from app.schemas.assistant import (
    AssistantChatRequest,
    AssistantChatResponse,
    FoodAlternativeRequest,
    FoodAlternativeResponse,
)
from app.services.assistant_service import (
    chat_with_assistant,
    compare_food_alternatives,
)

router = APIRouter(prefix="/assistant", tags=["AI Fitness & Nutrition Assistant"])


@router.post("/chat", response_model=AssistantChatResponse)
def assistant_chat(
    payload: AssistantChatRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AssistantChatResponse:
    """Chat with the grounded FitTrack AI fitness and nutrition assistant."""
    return chat_with_assistant(db, current_user, payload)


@router.post("/food-alternatives", response_model=FoodAlternativeResponse)
def food_alternatives(
    payload: FoodAlternativeRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> FoodAlternativeResponse:
    """Find allergy-safe food replacements with verified DB nutritional comparisons."""
    return compare_food_alternatives(db, current_user, payload)
