"""Runtime configuration for CLIPORA AI."""
import os
from pathlib import Path

DATA_DIR = Path(os.environ.get("DATA_DIR", "/data"))
MEDIA_DIR = DATA_DIR / "media"
DB_PATH = DATA_DIR / "clipora.db"

OPENAI_API_KEY = os.environ.get("OPENAI_API_KEY", "").strip()
OPENAI_BASE = os.environ.get("OPENAI_BASE_URL", "https://api.openai.com/v1").rstrip("/")
TRANSCRIBE_MODEL = os.environ.get("OPENAI_TRANSCRIBE_MODEL", "whisper-1")
ANALYZE_MODEL = os.environ.get("OPENAI_ANALYZE_MODEL", "gpt-4o-mini")

JWT_SECRET = os.environ.get("JWT_SECRET", "dev-only-insecure-secret")
TOKEN_TTL = 60 * 60 * 24 * 30  # 30 days
TOKEN_TTL_SECONDS = 60 * 60 * 24 * 30

MAX_UPLOAD_BYTES = int(os.environ.get("MAX_UPLOAD_BYTES", str(2 * 1024 * 1024 * 1024)))
ALLOWED_EXTENSIONS = {".mp4", ".mov", "webm", ".m4v", ".mkv", ".avi"}

MEDIA_DIR.mkdir(parents=True, exist_ok=True)
