import asyncio
from collections import OrderedDict
import logging

import edge_tts

from app.schemas.voice import RegionalVoiceInfo

logger = logging.getLogger(__name__)

REGIONAL_VOICE_MAP: dict[str, RegionalVoiceInfo] = {
    "en-IN": RegionalVoiceInfo(
        language_code="en-IN",
        voice_name="en-IN-NeerjaNeural",
        language_label="English (India)",
    ),
    "ta-IN": RegionalVoiceInfo(
        language_code="ta-IN",
        voice_name="ta-IN-PallaviNeural",
        language_label="Tamil (தமிழ்)",
    ),
    "hi-IN": RegionalVoiceInfo(
        language_code="hi-IN",
        voice_name="hi-IN-SwaraNeural",
        language_label="Hindi (हिन्दी)",
    ),
    "te-IN": RegionalVoiceInfo(
        language_code="te-IN",
        voice_name="te-IN-ShrutiNeural",
        language_label="Telugu (తెలుగు)",
    ),
    "kn-IN": RegionalVoiceInfo(
        language_code="kn-IN",
        voice_name="kn-IN-SapnaNeural",
        language_label="Kannada (ಕನ್ನಡ)",
    ),
    "ml-IN": RegionalVoiceInfo(
        language_code="ml-IN",
        voice_name="ml-IN-SobhanaNeural",
        language_label="Malayalam (മലയാളം)",
    ),
}

_BASE_LANG_FALLBACK: dict[str, str] = {
    "en": "en-IN",
    "ta": "ta-IN",
    "hi": "hi-IN",
    "te": "te-IN",
    "kn": "kn-IN",
    "ml": "ml-IN",
}

_TTS_CACHE_MAX_ENTRIES = 256
_tts_audio_cache: OrderedDict[tuple[str, str], bytes] = OrderedDict()
_in_flight_tts: dict[tuple[str, str], asyncio.Task[bytes]] = {}


class TtsUnavailableError(RuntimeError):
    """Raised when regional neural TTS synthesis fails or times out."""


def resolve_regional_voice(language_code: str) -> RegionalVoiceInfo:
    """Resolve a locale tag (e.g. 'ta-IN' or 'ta') to a regional neural voice."""
    normalized = (language_code or "").strip()
    for key, info in REGIONAL_VOICE_MAP.items():
        if key.lower() == normalized.lower():
            return info

    base = normalized.split("-")[0].lower()
    mapped_locale = _BASE_LANG_FALLBACK.get(base, "en-IN")
    return REGIONAL_VOICE_MAP[mapped_locale]


def list_regional_voices() -> list[RegionalVoiceInfo]:
    """Return all supported regional voice profiles."""
    return list(REGIONAL_VOICE_MAP.values())


def clear_tts_cache() -> None:
    """Clear the in-memory MP3 phrase cache (primarily for tests)."""
    _tts_audio_cache.clear()
    _in_flight_tts.clear()


async def _collect_edge_tts_audio(text: str, voice_name: str) -> bytes:
    """Stream MP3 audio chunks from Edge neural TTS."""
    communicator = edge_tts.Communicate(text=text, voice=voice_name, rate="+6%")
    chunks: list[bytes] = []
    async for chunk in communicator.stream():
        if chunk.get("type") == "audio" and chunk.get("data"):
            chunks.append(chunk["data"])
    audio_bytes = b"".join(chunks)
    if not audio_bytes:
        raise TtsUnavailableError("Synthesizer produced empty audio.")
    return audio_bytes


async def synthesize_regional_speech(
    text: str,
    language_code: str,
    timeout_seconds: float = 8.0,
) -> tuple[bytes, RegionalVoiceInfo]:
    """Synthesize natural regional speech as MP3 bytes with LRU caching."""
    clean_text = " ".join(text.split())
    if not clean_text:
        raise ValueError("Speech text must not be empty.")

    voice_info = resolve_regional_voice(language_code)
    cache_key = (voice_info.language_code, clean_text)

    cached = _tts_audio_cache.get(cache_key)
    if cached is not None:
        _tts_audio_cache.move_to_end(cache_key)
        return cached, voice_info

    task = _in_flight_tts.get(cache_key)
    owns_task = False
    if task is None:
        task = asyncio.create_task(
            asyncio.wait_for(
                _collect_edge_tts_audio(clean_text, voice_info.voice_name),
                timeout=timeout_seconds,
            )
        )
        _in_flight_tts[cache_key] = task
        owns_task = True

    try:
        audio_bytes = await task
    except Exception as exc:
        logger.warning(
            "Regional TTS synthesis failed for %s (%s): %s",
            voice_info.language_code,
            voice_info.voice_name,
            exc,
        )
        raise TtsUnavailableError(
            f"Regional voice synthesis unavailable for {voice_info.language_code}."
        ) from exc
    finally:
        if owns_task and _in_flight_tts.get(cache_key) is task:
            _in_flight_tts.pop(cache_key, None)

    _tts_audio_cache[cache_key] = audio_bytes
    _tts_audio_cache.move_to_end(cache_key)
    if len(_tts_audio_cache) > _TTS_CACHE_MAX_ENTRIES:
        _tts_audio_cache.popitem(last=False)

    return audio_bytes, voice_info
