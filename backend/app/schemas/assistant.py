from pydantic import BaseModel, Field

from app.schemas.food import FoodItemResponse


class ChatHistoryMessage(BaseModel):
    role: str = Field(pattern="^(user|assistant)$")
    content: str = Field(min_length=1, max_length=1500)


class AssistantChatRequest(BaseModel):
    message: str = Field(min_length=2, max_length=1000)
    history: list[ChatHistoryMessage] = Field(default_factory=list, max_length=10)


class AssistantChatResponse(BaseModel):
    reply: str
    source: str
    referenced_data_note: str
    disclaimer: str


class FoodAlternativeRequest(BaseModel):
    food_name: str = Field(min_length=2, max_length=140)
    preference_note: str | None = Field(default=None, max_length=200)


class FoodAlternativeComparison(BaseModel):
    alternative: FoodItemResponse
    calorie_difference: float
    protein_difference_g: float
    comparison_summary: str


class FoodAlternativeResponse(BaseModel):
    original_food: FoodItemResponse
    alternatives: list[FoodAlternativeComparison]
    explanation: str
    source: str
    disclaimer: str
