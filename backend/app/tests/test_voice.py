import asyncio

import pytest
from fastapi.testclient import TestClient

from app.services import voice_service


def _register_and_get_headers(client: TestClient, email: str = "voice@example.com") -> dict[str, str]:
    reg_res = client.post(
        "/api/v1/auth/register",
        json={
            "email": email,
            "password": "StrongPassword123",
            "name": "Meena Sundaram",
            "age": 24,
            "gender": "female",
            "height_cm": 162.0,
            "weight_kg": 58.0,
            "fitness_goal": "general_fitness",
            "activity_level": "moderate",
            "dietary_preference": "vegetarian",
            "allergies": [],
            "preferred_language": "ta-IN",
        },
    )
    assert reg_res.status_code == 201
    token = reg_res.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def test_list_regional_voices_requires_auth_and_returns_supported_languages(
    client: TestClient,
) -> None:
    unauth = client.get("/api/v1/voice/voices")
    assert unauth.status_code == 401

    headers = _register_and_get_headers(client)
    res = client.get("/api/v1/voice/voices", headers=headers)
    assert res.status_code == 200
    voices = res.json()
    locales = {item["language_code"]: item["voice_name"] for item in voices}
    assert locales["ta-IN"] == "ta-IN-PallaviNeural"
    assert locales["hi-IN"] == "hi-IN-SwaraNeural"
    assert locales["te-IN"] == "te-IN-ShrutiNeural"
    assert locales["kn-IN"] == "kn-IN-SapnaNeural"
    assert locales["ml-IN"] == "ml-IN-SobhanaNeural"
    assert locales["en-IN"] == "en-IN-NeerjaNeural"


def test_synthesize_regional_tts_caches_audio_and_normalizes_locale(
    client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    voice_service.clear_tts_cache()
    calls: list[tuple[str, str]] = []

    async def fake_collect(text: str, voice_name: str) -> bytes:
        calls.append((text, voice_name))
        return b"ID3-FAKE-MP3-BYTES"

    monkeypatch.setattr(voice_service, "_collect_edge_tts_audio", fake_collect)
    headers = _register_and_get_headers(client, email="voicecache@example.com")

    first = client.post(
        "/api/v1/voice/tts",
        json={"text": "  நல்ல   நிலை. தொடருங்கள். ", "language_code": "ta-IN"},
        headers=headers,
    )
    assert first.status_code == 200
    assert first.headers["content-type"] == "audio/mpeg"
    assert first.headers["x-voice-name"] == "ta-IN-PallaviNeural"
    assert first.headers["x-voice-language"] == "ta-IN"
    assert first.content == b"ID3-FAKE-MP3-BYTES"
    assert len(calls) == 1

    # Repeated normalized cue must be served from cache without calling Edge TTS again
    second = client.post(
        "/api/v1/voice/tts",
        json={"text": "நல்ல நிலை. தொடருங்கள்.", "language_code": "ta"},
        headers=headers,
    )
    assert second.status_code == 200
    assert second.content == b"ID3-FAKE-MP3-BYTES"
    assert len(calls) == 1


def test_synthesize_regional_tts_validates_text_and_handles_upstream_failure(
    client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    voice_service.clear_tts_cache()
    headers = _register_and_get_headers(client, email="voicefail@example.com")

    blank_res = client.post(
        "/api/v1/voice/tts",
        json={"text": "   ", "language_code": "ta-IN"},
        headers=headers,
    )
    assert blank_res.status_code == 422

    async def failing_collect(text: str, voice_name: str) -> bytes:
        raise RuntimeError("Network offline")

    monkeypatch.setattr(voice_service, "_collect_edge_tts_audio", failing_collect)

    failed_res = client.post(
        "/api/v1/voice/tts",
        json={"text": "பயிற்சி தொடங்கியது.", "language_code": "ta-IN"},
        headers=headers,
    )
    assert failed_res.status_code == 503


def test_synthesize_regional_tts_coalesces_concurrent_requests(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    voice_service.clear_tts_cache()
    upstream_calls = 0

    async def slow_collect(text: str, voice_name: str) -> bytes:
        nonlocal upstream_calls
        upstream_calls += 1
        await asyncio.sleep(0.05)
        return b"COALESCED-MP3"

    monkeypatch.setattr(voice_service, "_collect_edge_tts_audio", slow_collect)

    async def run_parallel() -> tuple[tuple[bytes, object], tuple[bytes, object]]:
        return await asyncio.gather(
            voice_service.synthesize_regional_speech("நல்ல நிலை.", "ta-IN"),
            voice_service.synthesize_regional_speech("நல்ல நிலை.", "ta-IN"),
        )

    first, second = asyncio.run(run_parallel())
    assert first[0] == b"COALESCED-MP3"
    assert second[0] == b"COALESCED-MP3"
    assert upstream_calls == 1
