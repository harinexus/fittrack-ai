from pydantic import BaseModel, Field, field_validator


class TtsSynthesisRequest(BaseModel):
    """Payload for generating regional neural voice coaching audio."""

    text: str = Field(..., min_length=1, max_length=240)
    language_code: str = Field(default="en-IN", min_length=2, max_length=16)

    @field_validator("text")
    @classmethod
    def strip_and_validate_text(cls, value: str) -> str:
        cleaned = " ".join(value.split())
        if not cleaned:
            raise ValueError("Speech text must not be empty.")
        return cleaned


class RegionalVoiceInfo(BaseModel):
    """Metadata describing an available regional coaching voice."""

    language_code: str
    voice_name: str
    language_label: str
