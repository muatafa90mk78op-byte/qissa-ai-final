import json
import shutil
import tempfile
from pathlib import Path

from fastapi import Depends, FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.responses import FileResponse
from pydantic import BaseModel, EmailStr
from sqlalchemy import select
from sqlalchemy.orm import Session

from . import pipeline
from .config import MEDIA_DIR
from .db import Base, engine, get_db
from .media import clip_payload, project_payload, remove_tree, stream_video, zip_clips
from .models import Clip, Project, User
from .security import create_token, current_user, hash_password, verify_password

MAX_UPLOAD = 2 * 1024 * 1024 * 1024
ALLOWED = {".mp4", ".mov", ".webm", ".mkv", ".m4v"}

Base.metadata.create_all(engine)
MEDIA_DIR.mkdir(parents=True, exist_ok=True)

app = FastAPI(title="CLIPORA AI", version="1.0.0")


class Credentials(BaseModel):
    email: EmailStr
    password: str
    name: str = ""


class ClipUpdate(BaseModel):
    title: str | None = None
    start: float | None = None
    end: float | None = None


def auth_payload(user: User) -> dict:
    return {
        "token": create_token(user.id),
        "user": {"id": user.id, "email": user.email, "name": user.name},
    }


def owned_project(db: Session, project_id: str, user: User) -> Project:
    project = db.get(Project, project_id)
    if not project or project.user_id != user.id:
        raise HTTPException(status_code=404, detail="Project not found.")
    return project


@app.get("/api/health")
def health():
    return {"ok": True, "service": "clipora-ai", "ai": pipeline.ai.ai_available()}


# --------------------------------------------------------------------------- auth

@app.post("/api/auth/register")
def register(body: Credentials, db: Session = Depends(get_db)):
    email = body.email.lower().strip()
    if len(body.password) < 8:
        raise HTTPException(status_code=400, detail="Use at least 8 characters for your password.")
    if db.scalar(select(User).where(User.email == email)):
        raise HTTPException(status_code=409, detail="An account with this email already exists.")
    user = User(
        email=email,
        name=body.name.strip()[:120] or email.split("@")[0],
        password_hash=hash_password(body.password),
    )
    db.add(user)
    db.commit()
    return auth_payload(user)


@app.post("/api/auth/login")
def login(body: Credentials, db: Session = Depends(get_db)):
    user = db.scalar(select(User).where(User.email == body.email.lower().strip()))
    if not user or not verify_password(body.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Wrong email or password.")
    return auth_payload(user)


@app.get("/api/auth/me")
def me(user: User = Depends(current_user)):
    return {"id": user.id, "email": user.email, "name": user.name}


# --------------------------------------------------------------------------- projects

@app.get("/api/projects")
def list_projects(user: User = Depends(current_user), db: Session = Depends(get_db)):
    projects = db.scalars(
        select(Project).where(Project.user_id == user.id).order_by(Project.created_at.desc())
    ).all()
    return [project_payload(p) for p in projects]


@app.post("/api/projects", status_code=201)
async def create_project(
    file: UploadFile = File(...),
    title: str = Form(""),
    clip_count: int = Form(4),
    min_duration: float = Form(20),
    max_duration: float = Form(60),
    quality: str = Form("1080p"),
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    suffix = Path(file.filename or "").suffix.lower()
    if suffix not in ALLOWED:
        raise HTTPException(
            status_code=400,
            detail="Unsupported file type. Upload MP4, MOV, WebM, MKV or M4V.",
        )
    clip_count = max(1, min(12, clip_count))
    min_duration = max(5.0, min(120.0, min_duration))
    max_duration = max(min_duration + 3, min(180.0, max_duration))
    if quality not in ("720p", "1080p"):
        quality = "1080p"

    project = Project(
        user_id=user.id,
        title=(title.strip() or Path(file.filename or "Untitled").stem)[:180],
        source_name=(file.filename or "video")[:255],
        clip_count=clip_count,
        min_duration=min_duration,
        max_duration=max_duration,
        quality=quality,
        status="queued",
        stage="Uploading",
    )
    db.add(project)
    db.commit()

    target_dir = MEDIA_DIR / "sources" / project.id
    target_dir.mkdir(parents=True, exist_ok=True)
    target = target_dir / f"source{suffix}"

    written = 0
    try:
        with target.open("wb") as out:
            while chunk := await file.read(1024 * 1024):
                written += len(chunk)
                if written > MAX_UPLOAD:
                    raise HTTPException(status_code=413, detail="Files up to 2 GB are supported.")
                out.write(chunk)
    except HTTPException:
        remove_tree(target_dir)
        db.delete(project)
        db.commit()
        raise
    except Exception:
        remove_tree(target_dir)
        db.delete(project)
        db.commit()
        raise HTTPException(status_code=400, detail="The upload was interrupted. Try again.")
    finally:
        await file.close()

    if written == 0:
        remove_tree(target_dir)
        db.delete(project)
        db.commit()
        raise HTTPException(status_code=400, detail="The uploaded file is empty.")

    project.source_path = str(target)
    project.stage = "Queued"
    db.commit()
    pipeline.start_job(pipeline.process_project, project.id)
    return project_payload(project)


@app.get("/api/projects/{project_id}")
def get_project(project_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    return project_payload(owned_project(db, project_id, user), with_transcript=True)


@app.delete("/api/projects/{project_id}")
def delete_project(project_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    project = owned_project(db, project_id, user)
    remove_tree(MEDIA_DIR / "sources" / project.id)
    remove_tree(MEDIA_DIR / "clips" / project.id)
    db.delete(project)
    db.commit()
    return {"ok": True}


@app.post("/api/projects/{project_id}/retry")
def retry_project(project_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    project = owned_project(db, project_id, user)
    if project.status == "processing":
        raise HTTPException(status_code=409, detail="This project is already processing.")
    project.status = "queued"
    project.stage = "Queued"
    project.progress = 0
    project.error = ""
    db.commit()
    pipeline.start_job(pipeline.process_project, project.id)
    return project_payload(project)


@app.get("/api/projects/{project_id}/video")
def project_video(project_id: str, request: Request, user: User = Depends(current_user),
                  db: Session = Depends(get_db)):
    project = owned_project(db, project_id, user)
    path = Path(project.source_path)
    if not path.exists():
        raise HTTPException(status_code=404, detail="Source video is no longer available.")
    return stream_video(path, request)


@app.get("/api/projects/{project_id}/export")
def export_project(project_id: str, user: User = Depends(current_user),
                   db: Session = Depends(get_db)):
    project = owned_project(db, project_id, user)
    clip_dir = MEDIA_DIR / "clips" / project.id
    ready = [c for c in project.clips if c.file_name]
    if not ready:
        raise HTTPException(status_code=409, detail="No rendered clips to export yet.")
    temp = Path(tempfile.mkstemp(suffix=".zip")[1])
    safe = "".join(ch for ch in project.title if ch.isalnum() or ch in " -_")[:60].strip() or "clips"
    zip_clips([(clip_dir / c.file_name, f"{safe}-{i + 1}.mp4") for i, c in enumerate(ready)], temp)
    return FileResponse(temp, media_type="application/zip", filename=f"{safe}.zip",
                        background=None)


# --------------------------------------------------------------------------- clips

@app.patch("/api/clips/{clip_id}")
def update_clip(clip_id: str, body: ClipUpdate, user: User = Depends(current_user),
                db: Session = Depends(get_db)):
    clip = db.get(Clip, clip_id)
    if not clip:
        raise HTTPException(status_code=404, detail="Clip not found.")
    project = owned_project(db, clip.project_id, user)

    changed_range = False
    if body.title is not None:
        clip.title = body.title.strip()[:180] or clip.title
    if body.start is not None and body.end is not None:
        start = max(0.0, min(body.start, project.duration))
        end = min(project.duration, max(body.end, start + 1))
        if end - start > 1:
            if abs(start - clip.start) > 0.01 or abs(end - clip.end) > 0.01:
                changed_range = True
            clip.start, clip.end = round(start, 2), round(end, 2)
    db.commit()

    if changed_range:
        clip.status = "rendering"
        clip.error = ""
        db.commit()
        pipeline.start_job(pipeline.rerender_clip, clip.id)
    return clip_payload(clip)


def _clip_file(clip_id: str, user: User, db: Session, attr: str) -> Path:
    clip = db.get(Clip, clip_id)
    if not clip:
        raise HTTPException(status_code=404, detail="Clip not found.")
    owned_project(db, clip.project_id, user)
    name = getattr(clip, attr)
    if not name:
        raise HTTPException(status_code=409, detail="This clip is still rendering.")
    path = MEDIA_DIR / "clips" / clip.project_id / name
    if not path.exists():
        raise HTTPException(status_code=404, detail="Clip file is missing.")
    return path


@app.get("/api/clips/{clip_id}/download")
def download_clip(clip_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    path = _clip_file(clip_id, user, db, "file_name")
    clip = db.get(Clip, clip_id)
    safe = "".join(ch for ch in clip.title if ch.isalnum() or ch in " -_")[:60].strip() or "clip"
    return FileResponse(path, media_type="video/mp4", filename=f"{safe}.mp4")


@app.get("/api/clips/{clip_id}/media")
def clip_media(clip_id: str, request: Request, user: User = Depends(current_user),
               db: Session = Depends(get_db)):
    return stream_video(_clip_file(clip_id, user, db, "file_name"), request)


@app.get("/api/clips/{clip_id}/thumbnail")
def clip_thumbnail(clip_id: str, user: User = Depends(current_user),
                   db: Session = Depends(get_db)):
    return FileResponse(_clip_file(clip_id, user, db, "thumb_name"), media_type="image/jpeg")
