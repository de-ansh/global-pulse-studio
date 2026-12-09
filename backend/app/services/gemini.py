"""Thin Gemini generateContent client shared by the script writer and the AI fact checks.

The API key is sent in a header (never the URL) so it can't leak through error messages,
and every failure becomes an HTTPException with an actionable message.
"""
import asyncio
import base64
import io
import json
import logging
import wave
from typing import Any, Dict, List, Optional, Tuple

import httpx
from fastapi import HTTPException, status

from app.config import settings

logger = logging.getLogger(__name__)

GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"


def bad_gateway(detail: str) -> HTTPException:
    return HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=detail)


async def request(
    system: str,
    prompt: str,
    *,
    schema: Optional[Dict[str, Any]] = None,
    tools: Optional[List[Dict[str, Any]]] = None,
    temperature: float = 0.2,
    max_tokens: int = 32768,
) -> Tuple[Dict[str, Any], str]:
    """POST one generateContent request. Returns (raw response payload, model id)."""
    if not settings.GEMINI_API_KEY:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="AI features are not configured. Set GPS_GEMINI_API_KEY (Google AI Studio key) in backend/.env and restart.",
        )
    model = settings.GEMINI_MODEL
    config: Dict[str, Any] = {"temperature": temperature, "maxOutputTokens": max_tokens}
    if schema:
        config.update(responseMimeType="application/json", responseSchema=schema)
    body: Dict[str, Any] = {
        "systemInstruction": {"parts": [{"text": system}]},
        "contents": [{"role": "user", "parts": [{"text": prompt}]}],
        "generationConfig": config,
    }
    if tools:
        body["tools"] = tools
    try:
        async with httpx.AsyncClient(timeout=settings.GEMINI_TIMEOUT_SECONDS) as client:
            res = await client.post(GEMINI_URL.format(model=model), json=body, headers={"x-goog-api-key": settings.GEMINI_API_KEY})
    except httpx.HTTPError as exc:
        logger.warning("Gemini request failed: %s", type(exc).__name__)
        raise bad_gateway("Could not reach Gemini. Check your connection and try again.")
    if res.status_code != 200:
        try:
            message = res.json().get("error", {}).get("message", "")
        except ValueError:
            message = ""
        hint = f" Check GPS_GEMINI_MODEL ('{model}')." if res.status_code == 404 else ""
        raise bad_gateway(f"Gemini error (HTTP {res.status_code}): {message[:300]}{hint}")
    return res.json(), model


def response_text(payload: Dict[str, Any], cut_off_hint: str = "") -> str:
    """The answer text of a response (thought parts excluded); ValueError on block, empty or truncated output."""
    block = (payload.get("promptFeedback") or {}).get("blockReason")
    if block:
        raise ValueError(f"Gemini blocked the request ({block}).")
    candidates = payload.get("candidates") or []
    if not candidates:
        raise ValueError("Gemini returned no answer.")
    if candidates[0].get("finishReason") == "MAX_TOKENS":
        raise ValueError(f"Gemini's answer was cut off by the output limit. {cut_off_hint}".strip())
    return "".join(p.get("text", "") for p in (candidates[0].get("content") or {}).get("parts", []) if not p.get("thought"))


def parse_json_response(payload: Dict[str, Any], cut_off_hint: str = "") -> Dict[str, Any]:
    text = response_text(payload, cut_off_hint)
    try:
        data = json.loads(text)
    except json.JSONDecodeError as exc:
        raise ValueError(f"Gemini returned malformed JSON (finish reason {payload['candidates'][0].get('finishReason')}).") from exc
    if not isinstance(data, dict):
        raise ValueError("Gemini's answer was not a JSON object.")
    return data


async def generate_json(system: str, prompt: str, schema: Dict[str, Any], *, cut_off_hint: str = "", **kwargs: Any) -> Tuple[Dict[str, Any], str]:
    """Structured-output call. Returns (parsed JSON object, model id)."""
    payload, model = await request(system, prompt, schema=schema, **kwargs)
    try:
        return parse_json_response(payload, cut_off_hint), model
    except ValueError as exc:
        raise bad_gateway(str(exc))


async def request_audio(text: str, *, voice: Optional[str] = None) -> bytes:
    """Synthesise narration with Gemini TTS and return a 24 kHz mono 16-bit WAV.

    Gemini returns raw PCM in base64 chunks with no container and no word-level timestamps, so we wrap the
    samples in a WAV header ourselves. Callers pace the timeline from word counts (see ``production.py``).
    """
    if not settings.GEMINI_API_KEY:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Narration audio is not configured. Set GPS_GEMINI_API_KEY (Google AI Studio key) in backend/.env and restart.",
        )
    model = settings.GEMINI_TTS_MODEL
    body: Dict[str, Any] = {
        "contents": [{"role": "user", "parts": [{"text": text}]}],
        "generationConfig": {
            "responseModalities": ["AUDIO"],
            "speechConfig": {
                "voiceConfig": {
                    "prebuiltVoiceConfig": {"voiceName": voice or settings.GEMINI_TTS_VOICE}
                }
            },
        },
    }
    payload = await _post_with_retry(model, body, "narration audio", "GPS_GEMINI_TTS_MODEL")
    chunks: List[bytes] = []
    for part in _inline_parts(payload, "narration"):
        try:
            chunks.append(base64.b64decode(part["data"]))
        except (ValueError, TypeError) as exc:
            raise bad_gateway("Gemini returned malformed narration audio.") from exc
    if not chunks:
        raise bad_gateway("Gemini returned no narration audio.")

    buf = io.BytesIO()
    with wave.open(buf, "wb") as wav:
        wav.setnchannels(1)
        wav.setsampwidth(2)
        wav.setframerate(24000)
        wav.writeframes(b"".join(chunks))
    return buf.getvalue()


async def _post_with_retry(model: str, body: Dict[str, Any], what: str, model_env: str) -> Dict[str, Any]:
    """POST a generateContent body, waiting and retrying on 429 (per-minute limits). Returns the JSON payload."""
    try:
        async with httpx.AsyncClient(timeout=settings.GEMINI_TIMEOUT_SECONDS) as client:
            for wait in (5, 15, 30, None):
                res = await client.post(
                    GEMINI_URL.format(model=model),
                    json=body,
                    headers={"x-goog-api-key": settings.GEMINI_API_KEY},
                )
                if res.status_code != 429 or wait is None:
                    break
                await asyncio.sleep(wait)
    except httpx.HTTPError as exc:
        logger.warning("Gemini %s request failed: %s", what, type(exc).__name__)
        raise bad_gateway(f"Could not reach Gemini for {what}. Check your connection and try again.")
    if res.status_code != 200:
        try:
            message = res.json().get("error", {}).get("message", "")
        except ValueError:
            message = ""
        hint = f" Check {model_env} ('{model}')." if res.status_code == 404 else ""
        raise bad_gateway(f"Gemini {what} error (HTTP {res.status_code}): {message[:300]}{hint}")
    return res.json()


def _inline_parts(payload: Dict[str, Any], what: str) -> List[Dict[str, Any]]:
    """The inlineData parts of the first candidate; 502 when the request was blocked."""
    block = (payload.get("promptFeedback") or {}).get("blockReason")
    if block:
        raise bad_gateway(f"Gemini blocked the {what} request ({block}).")
    candidates = payload.get("candidates") or []
    parts = ((candidates[0].get("content") or {}).get("parts") or []) if candidates else []
    return [p["inlineData"] for p in parts if (p.get("inlineData") or {}).get("data")]


async def request_image(prompt: str) -> Tuple[bytes, str]:
    """Generate one 16:9 image with Gemini. Returns (image bytes, mime type)."""
    if not settings.GEMINI_API_KEY:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Image generation is not configured. Set GPS_GEMINI_API_KEY (Google AI Studio key) in backend/.env and restart.",
        )
    body: Dict[str, Any] = {
        "contents": [{"role": "user", "parts": [{"text": prompt}]}],
        "generationConfig": {"responseModalities": ["IMAGE"], "imageConfig": {"aspectRatio": "16:9"}},
    }
    payload = await _post_with_retry(settings.GEMINI_IMAGE_MODEL, body, "image", "GPS_GEMINI_IMAGE_MODEL")
    images = _inline_parts(payload, "image")
    if not images:
        raise bad_gateway("Gemini returned no image. Try rewording the line's visual description.")
    try:
        return base64.b64decode(images[0]["data"]), (images[0].get("mimeType") or "image/png").lower()
    except (ValueError, TypeError) as exc:
        raise bad_gateway("Gemini returned a malformed image.") from exc
