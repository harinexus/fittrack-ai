from fastapi import APIRouter, Depends, HTTPException, Response, status

from app.core.deps import get_current_user
from app.models.user import User
from app.schemas.voice import RegionalVoiceInfo, TtsSynthesisRequest
from app.services.voice_service import (
    TtsUnavailableError,
    list_regional_voices,
    synthesize_regional_speech,
)

router = APIRouter(prefix="/voice", tags=["Regional Voice Coaching"])


@router.get("/voices", response_model=list[RegionalVoiceInfo])
def get_supported_voices(
    current_user: User = Depends(get_current_user),
) -> list[RegionalVoiceInfo]:
    """List regional neural voices supported for workout coaching."""
    _ = current_user
    return list_regional_voices()


@router.post(
    "/tts",
    responses={
        200: {"content": {"audio/mpeg": {}}},
        503: {"description": "Regional TTS synthesizer temporarily unavailable"},
    },
)
async def synthesize_voice_cue(
    payload: TtsSynthesisRequest,
    current_user: User = Depends(get_current_user),
) -> Response:
    """Generate MP3 speech audio in the user's selected regional language."""
    _ = current_user
    try:
        audio_bytes, voice_info = await synthesize_regional_speech(
            text=payload.text,
            language_code=payload.language_code,
        )
    except TtsUnavailableError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc

    return Response(
        content=audio_bytes,
        media_type="audio/mpeg",
        headers={
            "X-Voice-Name": voice_info.voice_name,
            "X-Voice-Language": voice_info.language_code,
            "Cache-Control": "private, max-age=86400",
        },
    )
