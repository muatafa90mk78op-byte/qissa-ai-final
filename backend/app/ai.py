"""Thin OpenAI client for transcription and clip selection (no SDK dependency)."""
import json
import os
from pathlib import Path

import requests

from .config import ANALYZE_MODEL, OPENAI_API_KEY, OPENAI_BASE, TRANSCRIBE_MODEL

TIMEOUT = 900


def ai_available() -> bool:
    return bool(OPENAI_API_KEY)


def _headers() -> dict:
    return {"Authorization": f"Bearer {OPENAI_API_KEY}"}


def transcribe_chunk(path: Path, language: str | None) -> dict:
    data = {
        "model": TRANSCRIBE_MODEL,
        "response_format": "verbose_json",
        "timestamp_granularities[]": "segment",
    }
    if language:
        data["language"] = language
    with path.open("rb") as fh:
        response = requests.post(
            f"{OPENAI_BASE}/audio/transcriptions",
            headers=_headers(),
            data=data,
            files={"file": (path.name, fh, "audio/mpeg")},
            timeout=TIMEOUT,
        )
    if response.status_code >= 400:
        raise RuntimeError(f"Transcription failed ({response.status_code}): {response.text[:300]}")
    return response.json()


def analyze_clips(transcript: list[dict], settings: dict) -> dict:
    """Ask the model for the strongest standalone moments, with JSON-only output."""
    lines = "\n".join(
        f"[{s['start']:.1f}-{s['end']:.1f}] {s['text']}" for s in transcript
    )
    prompt = f"""You are CLIPORA AI, an expert short-form video editor.

From the transcript below, choose the strongest moments that work as standalone vertical clips.

Rules:
- Return between 1 and {settings['count']} clips, only genuinely strong ones. Fewer is better than filler.
- Each clip must be {settings['min_duration']:.0f}-{settings['max_duration']:.0f} seconds long.
- Never cut mid-sentence: start at the beginning of a thought and end when it lands.
- Prefer a strong hook in the first 3 seconds, a complete idea, and a satisfying ending.
- No overlapping or duplicate clips.

Return ONLY JSON: {{"clips":[{{"start":number,"end":number,"title":"max 60 chars","hook":"the opening line","reason":"why it works","score":0-100,"tags":["..."]}}]}}

Transcript (seconds):
{lines}"""
    response = requests.post(
        f"{OPENAI_BASE}/chat/completions",
        headers={**_headers(), "Content-Type": "application/json"},
        json={
            "model": ANALYZE_MODEL,
            "temperature": 0.3,
            "response_format": {"type": "json_object"},
            "messages": [{"role": "user", "content": prompt}],
        },
        timeout=TIMEOUT,
    )
    if response.status_code >= 400:
        raise RuntimeError(f"Clip analysis failed ({response.status_code}): {response.text[:300]}")
    content = response.json()["choices"][0]["message"]["content"]
    try:
        return json.loads(content)
    except json.JSONDecodeError:
        raise RuntimeError("The analysis model returned an unreadable response.")


def ensure_dirs(path: Path) -> None:
    os.makedirs(path, exist_ok=True)
