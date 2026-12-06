# CLIPORA AI

Turn long videos into short, vertical, caption-ready clips.

Upload a podcast, interview or talk; CLIPORA transcribes it, asks an LLM to find the strongest
standalone moments, and renders 9:16 MP4s with FFmpeg.

Designed & Created by **Mustafa Mohammed Fares Abu Maamar**.

## Stack

| Layer | Tech |
| --- | --- |
| API | FastAPI + SQLAlchemy (SQLite) |
| Media | FFmpeg / ffprobe (cut, reframe, burn captions, thumbnails) |
| AI | OpenAI `whisper-1` (transcription) and `gpt-4o-mini` (clip selection) |
| Web | React 18 + Vite + React Router |

## Project layout

```
backend/app/        API, models, auth, AI client, FFmpeg pipeline
frontend/src/       React studio (pages, components, styles)
docker-compose.base44.yml   dev environment (see SETUP_NOTES in the environment repo)
```

## API surface

```
GET  /api/health
POST /api/auth/register | /api/auth/login      GET /api/auth/me
GET  /api/projects            POST /api/projects (multipart: file + settings)
GET  /api/projects/{id}       DELETE /api/projects/{id}
POST /api/projects/{id}/retry
GET  /api/projects/{id}/video    (range streaming)
GET  /api/projects/{id}/export   (zip of rendered clips)
PATCH /api/clips/{id}            (title / start / end -> re-render)
GET  /api/clips/{id}/media | /download | /thumbnail
```

## Configuration

| Variable | Required | Purpose |
| --- | --- | --- |
| `JWT_SECRET` | yes | signs session tokens |
| `OPENAI_API_KEY` | for AI | transcription + clip selection |
| `OPENAI_TRANSCRIBE_MODEL` | no | defaults to `whisper-1` |
| `OPENAI_ANALYZE_MODEL` | no | defaults to `gpt-4o-mini` |
| `DATA_DIR` | no | defaults to `/data` (SQLite + media) |

Without `OPENAI_API_KEY` the app still runs end to end: it falls back to an even split and the
project page says so explicitly. Add the key to enable real transcription and AI clip picks.

## Pipeline

1. `ffprobe` reads duration/streams; the audio track is chunked into 10-minute MP3s.
2. Each chunk is transcribed with timestamps; offsets are merged into one transcript.
3. The transcript is sent to the LLM, which returns scored, standalone moments.
4. Boundaries snap to sentence edges and are clamped to the requested duration window;
   overlapping picks are dropped.
5. FFmpeg cuts, centre-crops to 9:16, burns captions (Noto Sans Arabic for Arabic speech) and
   writes a thumbnail per clip.
