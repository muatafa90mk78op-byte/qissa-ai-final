"""Real video pipeline: probe -> audio -> transcript -> AI clip selection -> FFmpeg render."""
import json
import math
import re
import shutil
import subprocess
import threading
from pathlib import Path

from sqlalchemy.orm import Session

from . import ai
from .config import MEDIA_DIR
from .db import SessionLocal
from .models import Clip, Project

ASPECTS = {
    "9:16": (1080, 1920),
    "1:1": (1080, 1080),
    "16:9": (1920, 1080),
}
CHUNK_SECONDS = 600
_ARABIC = re.compile(r"[\u0600-\u06FF]")


# --------------------------------------------------------------------------- ffmpeg

def run(args: list[str], cwd: Path | None = None) -> str:
    proc = subprocess.run(args, cwd=str(cwd) if cwd else None, capture_output=True, text=True)
    if proc.returncode != 0:
        tail = (proc.stderr or proc.stdout or "").strip().splitlines()[-4:]
        raise RuntimeError(" ".join(tail) or f"{args[0]} failed")
    return proc.stdout


def probe(path: Path) -> dict:
    out = run([
        "ffprobe", "-v", "error", "-print_format", "json",
        "-show_format", "-show_streams", str(path),
    ])
    data = json.loads(out)
    video = next((s for s in data.get("streams", []) if s.get("codec_type") == "video"), None)
    audio = next((s for s in data.get("streams", []) if s.get("codec_type") == "audio"), None)
    if not video:
        raise RuntimeError("That file has no video track.")
    duration = float(data.get("format", {}).get("duration") or video.get("duration") or 0)
    if duration <= 0:
        raise RuntimeError("Could not read the video duration.")
    return {
        "duration": duration,
        "width": int(video.get("width") or 0),
        "height": int(video.get("height") or 0),
        "has_audio": bool(audio),
    }


def extract_audio(source: Path, workdir: Path) -> list[Path]:
    workdir.mkdir(parents=True, exist_ok=True)
    pattern = workdir / "chunk_%03d.mp3"
    run([
        "ffmpeg", "-y", "-i", str(source), "-vn", "-ac", "1", "-ar", "16000",
        "-b:a", "48k", "-f", "segment", "-segment_time", str(CHUNK_SECONDS),
        "-reset_timestamps", "1", str(pattern),
    ])
    chunks = sorted(workdir.glob("chunk_*.mp3"))
    if not chunks:
        raise RuntimeError("Could not extract audio from this video.")
    return chunks


# --------------------------------------------------------------------------- analysis

def transcribe(chunks: list[Path], language: str | None, on_progress) -> list[dict]:
    segments: list[dict] = []
    for index, chunk in enumerate(chunks):
        data = ai.transcribe_chunk(chunk, language)
        offset = index * CHUNK_SECONDS
        for seg in data.get("segments") or []:
            text = (seg.get("text") or "").strip()
            if not text:
                continue
            segments.append({
                "start": round(float(seg.get("start", 0)) + offset, 2),
                "end": round(float(seg.get("end", 0)) + offset, 2),
                "text": text,
            })
        on_progress(int((index + 1) / len(chunks) * 100))
    return segments


def _snap(transcript: list[dict], start: float, end: float, limit: float,
          settings: dict) -> tuple[float, float]:
    """Align boundaries to whole sentences and honour the duration window."""
    if transcript:
        start = min(transcript, key=lambda s: abs(s["start"] - start))["start"]
        end = min(transcript, key=lambda s: abs(s["end"] - end))["end"]
    end = min(end, limit)
    max_len = settings["max_duration"]
    if end - start > max_len:
        end = start + max_len
        if transcript:
            inside = [s for s in transcript if start < s["end"] <= end + 0.5]
            if inside:
                end = inside[-1]["end"]
    if end - start < settings["min_duration"]:
        end = min(start + settings["min_duration"], limit)
    return round(start, 2), round(max(end, start + 1), 2)


def _dedupe(candidates: list[dict]) -> list[dict]:
    kept: list[dict] = []
    for cand in sorted(candidates, key=lambda c: c["score"], reverse=True):
        clash = False
        for other in kept:
            overlap = min(cand["end"], other["end"]) - max(cand["start"], other["start"])
            if overlap > 0.3 * min(cand["end"] - cand["start"], other["end"] - other["start"]):
                clash = True
                break
        if not clash:
            kept.append(cand)
    return kept


def select_clips(transcript: list[dict], duration: float, settings: dict) -> tuple[list[dict], str]:
    if transcript and ai.ai_available():
        raw = ai.analyze_clips(transcript, settings)
        candidates = []
        for item in raw.get("clips", []):
            try:
                start, end = float(item["start"]), float(item["end"])
            except (KeyError, TypeError, ValueError):
                continue
            if not (0 <= start < end <= duration + 2):
                continue
            start, end = _snap(transcript, start, end, duration, settings)
            candidates.append({
                "start": start,
                "end": end,
                "title": str(item.get("title") or "Untitled moment")[:120],
                "hook": str(item.get("hook") or "")[:400],
                "reason": str(item.get("reason") or "")[:600],
                "score": max(0, min(100, int(float(item.get("score") or 0)))),
                "tags": [str(t)[:32] for t in (item.get("tags") or [])][:4],
            })
        chosen = _dedupe(candidates)[: settings["count"]]
        if chosen:
            return chosen, "ai"

    # Heuristic fallback: equal, sentence-aligned cuts. Clearly labelled in the UI.
    count = max(1, settings["count"])
    span = duration / count
    clips = []
    for index in range(count):
        start = index * span
        end = min(duration, start + span)
        start, end = _snap(transcript, start, end, duration, settings)
        clips.append({
            "start": start,
            "end": end,
            "title": f"Segment {index + 1}",
            "hook": "",
            "reason": "Even split (AI clip selection unavailable).",
            "score": 0,
            "tags": [],
        })
    return clips, "heuristic"


# --------------------------------------------------------------------------- render

def _font_family(text: str) -> str:
    if _ARABIC.search(text) and _has_font("Noto Sans Arabic"):
        return "Noto Sans Arabic"
    return "DejaVu Sans"


_font_cache: dict[str, bool] = {}


def _has_font(name: str) -> bool:
    if name not in _font_cache:
        try:
            out = run(["fc-list", f":family={name}"])
            _font_cache[name] = bool(out.strip())
        except Exception:
            _font_cache[name] = False
    return _font_cache[name]


def _srt(segments: list[dict], start: float, end: float) -> str:
    def stamp(value: float) -> str:
        ms = int(round(max(0.0, value) * 1000))
        h, ms = divmod(ms, 3_600_000)
        m, ms = divmod(ms, 60_000)
        s, ms = divmod(ms, 1000)
        return f"{h:02d}:{m:02d}:{s:02d},{ms:03d}"

    blocks, index = [], 1
    for seg in segments:
        if seg["end"] <= start or seg["start"] >= end:
            continue
        blocks.append(
            f"{index}\n{stamp(max(seg['start'], start) - start)} --> "
            f"{stamp(min(seg['end'], end) - start)}\n{seg['text']}\n"
        )
        index += 1
    return "\n".join(blocks)


def _caption_filter(text: str, srt_name: str, style: str) -> str:
    font = _font_family(text)
    if style == "minimal":
        force = (
            f"FontName={font},FontSize=15,PrimaryColour=&H00FFFFFF,"
            "BorderStyle=4,BackColour=&H88000000,Outline=0,Shadow=0,MarginV=90,Alignment=2"
        )
    else:
        force = (
            f"FontName={font},FontSize=19,PrimaryColour=&H00FFFFFF,Bold=1,"
            "BorderStyle=1,OutlineColour=&H00000000,Outline=3,Shadow=0,MarginV=110,Alignment=2"
        )
    return f"subtitles={srt_name}:force_style='{force}'"


def render_clip(project: Project, clip: Clip, transcript: list[dict], clip_dir: Path) -> None:
    width, height = ASPECTS.get("9:16", (1080, 1920))
    if project.quality == "720p":
        width, height = int(width * 2 / 3), int(height * 2 / 3)
    width -= width % 2
    height -= height % 2

    clip_dir.mkdir(parents=True, exist_ok=True)
    base = f"{project.id}-{clip.id}"
    out_name = f"{base}.mp4"
    out_path = clip_dir / out_name
    duration = max(1.0, clip.end - clip.start)

    filters = [
        f"scale={width}:{height}:force_original_aspect_ratio=increase",
        f"crop={width}:{height}",
        "setsar=1",
    ]
    srt_name = f"{base}.srt"
    captions = _srt(transcript, clip.start, clip.end)
    if captions:
        (clip_dir / srt_name).write_text(captions, encoding="utf-8")
        filters.append(_caption_filter(captions, srt_name, "bold"))

    args = [
        "ffmpeg", "-y", "-ss", f"{clip.start:.3f}", "-t", f"{duration:.3f}",
        "-i", str(Path(project.source_path)),
        "-vf", ",".join(filters),
        "-c:v", "libx264", "-preset", "veryfast", "-crf", "22",
        "-c:a", "aac", "-b:a", "128k", "-ac", "2",
        "-movflags", "+faststart", out_name,
    ]
    try:
        run(args, cwd=clip_dir)
    except RuntimeError:
        if not captions:
            raise
        # Caption burn-in failed (missing font/binary); deliver the clip without it.
        (clip_dir / srt_name).unlink(missing_ok=True)
        args[args.index("-vf") + 1] = ",".join(filters[:-1])
        run(args, cwd=clip_dir)
        clip.error = "Captions could not be burned into this clip."

    thumb_name = f"{base}.jpg"
    midpoint = clip.start + duration / 2
    run([
        "ffmpeg", "-y", "-ss", f"{midpoint:.3f}", "-i", str(Path(project.source_path)),
        "-frames:v", "1", "-vf", "scale=640:-2", thumb_name,
    ], cwd=clip_dir)

    clip.file_name = out_name
    clip.thumb_name = thumb_name
    clip.status = "ready"


# --------------------------------------------------------------------------- job

def _set(db: Session, project: Project, stage: str, progress: int) -> None:
    project.stage = stage
    project.progress = progress
    db.commit()


def process_project(project_id: str) -> None:
    db = SessionLocal()
    try:
        project = db.get(Project, project_id)
        if not project:
            return
        project.status = "processing"
        project.error = ""
        _set(db, project, "Inspecting the source video", 5)

        source = Path(project.source_path)
        if not source.exists():
            raise RuntimeError("The uploaded file is missing.")

        info = probe(source)
        project.duration = info["duration"]
        _set(db, project, "Reading the audio track", 12)
        if not info["has_audio"]:
            raise RuntimeError("This video has no audio track, so there is nothing to clip.")

        work = MEDIA_DIR / "work" / project.id
        chunks = extract_audio(source, work)
        _set(db, project, "Transcribing speech", 20)

        if ai.ai_available():
            transcript = transcribe(
                chunks, None,
                lambda pct: _set(db, project, "Transcribing speech", 20 + int(pct * 0.4)),
            )
        else:
            transcript = []
        project.transcript_json = json.dumps(transcript, ensure_ascii=False)
        _set(db, project, "Finding the strongest moments", 65)

        settings = {
            "count": project.clip_count,
            "min_duration": project.min_duration,
            "max_duration": project.max_duration,
        }
        candidates, mode = select_clips(transcript, project.duration, settings)
        project.ai_mode = mode

        for old in list(project.clips):
            db.delete(old)
        db.flush()

        clips = []
        for cand in candidates:
            clip = Clip(
                project_id=project.id,
                title=cand["title"],
                hook=cand["hook"],
                reason=cand["reason"],
                start=cand["start"],
                end=cand["end"],
                score=cand["score"],
                tags_json=json.dumps(cand["tags"]),
                status="rendering",
            )
            db.add(clip)
            clips.append(clip)
        db.commit()

        clip_dir = MEDIA_DIR / "clips" / project.id
        for index, clip in enumerate(clips):
            try:
                render_clip(project, clip, transcript, clip_dir)
            except RuntimeError as exc:
                clip.status = "failed"
                clip.error = str(exc)[:400]
            db.commit()
            _set(db, project, "Rendering clips", 70 + int((index + 1) / len(clips) * 30))

        project.status = "ready"
        project.stage = "Ready"
        project.progress = 100
        if mode == "heuristic" and not transcript:
            project.error = (
                "Add an OpenAI API key in Secrets to enable transcription and AI clip selection."
            )
        db.commit()
        shutil.rmtree(work, ignore_errors=True)
    except Exception as exc:  # surfaced to the user on the project card
        project = db.get(Project, project_id)
        if project:
            project.status = "failed"
            project.stage = "Failed"
            project.error = str(exc)[:500]
            db.commit()
    finally:
        db.close()


def rerender_clip(clip_id: str) -> None:
    db = SessionLocal()
    try:
        clip = db.get(Clip, clip_id)
        if not clip:
            return
        project = db.get(Project, clip.project_id)
        transcript = json.loads(project.transcript_json or "[]")
        clip.status = "rendering"
        clip.error = ""
        db.commit()
        render_clip(project, clip, transcript, MEDIA_DIR / "clips" / project.id)
    except Exception as exc:
        clip = db.get(Clip, clip_id)
        if clip:
            clip.status = "failed"
            clip.error = str(exc)[:400]
    finally:
        db.commit()
        db.close()


def start_job(target, *args) -> None:
    threading.Thread(target=target, args=args, daemon=True).start()
