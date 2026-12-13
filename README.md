# CLIPORA AI

**Turn Long Videos Into Powerful Moments.**

AI-powered long-form video analysis, highlight detection and short-form clipping studio.
Designed & Developed by Mustafa Mohammed Fares Abu Maamar.

## Current milestone

**Milestone 1 — Reliable ingestion + the four-screen application.**

| Area | Status |
| --- | --- |
| Dashboard, Create Project, Projects, Settings (EN + AR, RTL, dark/light) | Implemented |
| Link classification (YouTube metadata-only, Google Drive auth-required, direct media) | Implemented |
| Local upload with FFprobe verification (checksum, container, streams, duration) | Implemented |
| Private media storage with authenticated, range-capable playback | Implemented |
| Persisted ingestion job state machine + timeline | Implemented |
| Transcription, highlight detection, clip rendering, exports | Not in this milestone |

The product deliberately distinguishes **metadata** from a **verified media file**. A YouTube link is
classified `METADATA_ONLY` and never starts processing, because the YouTube Data API/oEmbed do not
provide an authorized downloadable file.

## Stack

- **Web client:** React 18 + Vite, custom design tokens, English/Arabic dictionaries with RTL.
- **API:** Express (Node 22), PostgreSQL for accounts/projects/assets/jobs, `pg` with SQL migrations.
- **Media:** FFprobe/FFmpeg for verification and thumbnails; files stay in private storage and are
  streamed only through an authenticated route.
- **Auth:** email + password with an httpOnly session cookie. Google sign-in and Drive import are
  intentionally shown as *not configured* until OAuth credentials exist.

## Running locally

```bash
cp .env.example .env          # adjust DATABASE_URL / JWT_SECRET
npm install
npm run migrate               # applies server/migrations/*.sql
npm run api                   # API on :8000
npm run dev                   # web client on :3000 (proxies /api)
```

FFprobe/FFmpeg must be installed (`apt-get install ffmpeg`).

## Tests

```bash
npm test                      # source classification + SSRF guard unit tests
```

## Data and privacy

- Source media is stored privately (`STORAGE_DIR`, default `.data/`) and served only to the signed-in
  owner through `/api/projects/:id/media`.
- Deleting a project removes its stored media; deleting an account removes all projects, media and
  settings.
- Link ingestion resolves DNS and refuses private, loopback and link-local addresses (SSRF guard),
  re-checking every redirect hop.

## Repository layout

```
server/            Express API, ingestion adapters, SQL migrations
src/               React client (pages, components, i18n, styles)
tests/             Node test runner unit tests
legacy-qissa/      Previous unrelated Qissa wa Ibrah studio, kept for reference
```
