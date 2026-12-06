import json
import shutil
import zipfile
from pathlib import Path

from fastapi import HTTPException, Request
from fastapi.responses import FileResponse, StreamingResponse

CHUNK = 1024 * 512


def stream_video(path: Path, request: Request) -> StreamingResponse:
    """Byte-range aware streaming so the browser can seek the source video."""
    size = path.stat().st_size
    range_header = request.headers.get("range")
    start, end = 0, size - 1
    status = 200
    headers = {"Accept-Ranges": "bytes", "Content-Type": "video/mp4"}

    if range_header and range_header.startswith("bytes="):
        try:
            raw = range_header.split("=", 1)[1].split(",")[0]
            first, _, last = raw.partition("-")
            start = int(first) if first else 0
            end = int(last) if last else size - 1
            if start >= size:
                raise ValueError
            end = min(end, size - 1)
            status = 206
            headers["Content-Range"] = f"bytes {start}-{end}/{size}"
        except ValueError:
            raise HTTPException(status_code=416, detail="Invalid range")

    length = end - start + 1
    headers["Content-Length"] = str(length)

    def body():
        with path.open("rb") as fh:
            fh.seek(start)
            remaining = length
            while remaining > 0:
                data = fh.read(min(CHUNK, remaining))
                if not data:
                    break
                remaining -= len(data)
                yield data

    return StreamingResponse(body(), status_code=status, headers=headers)


def zip_clips(paths: list[tuple[Path, str]], target: Path) -> Path:
    with zipfile.ZipFile(target, "w", zipfile.ZIP_STORED) as archive:
        for path, name in paths:
            if path.exists():
                archive.write(path, arcname=name)
    return target


def remove_tree(path: Path) -> None:
    shutil.rmtree(path, ignore_errors=True)


def clip_payload(clip) -> dict:
    return {
        "id": clip.id,
        "title": clip.title,
        "hook": clip.hook,
        "reason": clip.reason,
        "start": clip.start,
        "end": clip.end,
        "score": clip.score,
        "tags": json.loads(clip.tags_json or "[]"),
        "status": clip.status,
        "error": clip.error,
        "has_file": bool(clip.file_name),
        "duration": round(clip.end - clip.start, 2),
    }


def project_payload(project, with_transcript: bool = False) -> dict:
    data = {
        "id": project.id,
        "title": project.title,
        "status": project.status,
        "stage": project.stage,
        "progress": project.progress,
        "error": project.error,
        "ai_mode": project.ai_mode,
        "source_name": project.source_name,
        "duration": round(project.duration, 2),
        "created_at": project.created_at.isoformat() + "Z",
        "settings": {
            "clip_count": project.clip_count,
            "min_duration": project.min_duration,
            "max_duration": project.max_duration,
            "quality": project.quality,
        },
        "clips": [clip_payload(c) for c in project.clips],
    }
    if with_transcript:
        data["transcript"] = json.loads(project.transcript_json or "[]")
    return data
