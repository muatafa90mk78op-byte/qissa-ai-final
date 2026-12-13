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
- **Auth:** email + password with an httpOnly session cookie, plus **Sign in with Google** through
  the OAuth authorization-code flow (`prompt=select_account`, so Google lists the saved accounts and
  the user picks one). Google Drive import still needs its own connection.

## Running locally

```bash
cp .env.example .env          # adjust DATABASE_URL / JWT_SECRET
npm install
npm run migrate               # applies server/migrations/*.sql
npm run api                   # API on :8000
npm run dev                   # web client on :3000 (proxies /api)
```

FFprobe/FFmpeg must be installed (`apt-get install ffmpeg`).

### Sign in with Google

Google sign-in is live in the UI as soon as the OAuth client exists:

1. Google Cloud Console → **APIs & Services → Credentials → Create credentials → OAuth client ID**,
   application type **Web application**.
2. Add `<your app URL>/api/auth/google/callback` as an **Authorized redirect URI**.
3. Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` (in the Base44 dashboard's secret store when
   running here). `GOOGLE_REDIRECT_URI` is only needed when the public URL cannot be derived from the
   request.

Until both values are present the button stays disabled and the screen says Google sign-in is not
configured. The flow requests `prompt=select_account`, so Google always shows the account list and the
user chooses which saved account to continue with.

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

## Security

- **Hardened responses** (`server/security.js`): `nosniff`, `DENY` framing, `no-referrer`,
  locked-down CSP, restrictive `Permissions-Policy`, `no-store` caching, and HSTS whenever the
  request arrived over HTTPS.
- **CSRF protection:** every state-changing request must send `X-Requested-With: XMLHttpRequest`
  (the web client does this automatically). Cross-site forms and plain cross-origin fetches cannot
  set a custom header, so forged writes are rejected with `403 CSRF_REJECTED`.
- **Rate limiting:** a global per-client ceiling plus tighter budgets on sign-in, registration,
  source validation, link imports and uploads (`429` with `Retry-After`).
- **Accounts:** bcrypt hashes, constant-time login (no account enumeration by timing), passwords
  between 8 and 1024 characters, algorithm-pinned (`HS256`) session JWTs, `httpOnly`/`SameSite=Lax`
  cookies that also get `Secure` over HTTPS, and failed logins recorded in `audit_events`.
- **Input handling:** strict JSON body cap, bounded multipart fields, UUID validation before any
  project id reaches SQL or the filesystem, parameterized queries everywhere, and the SSRF guard on
  every outbound source fetch and redirect hop.

API clients other than the web app must send the CSRF header on `POST`/`PUT`/`DELETE`, for example:

```bash
curl -X POST http://localhost:8000/api/auth/login \
  -H 'Content-Type: application/json' -H 'X-Requested-With: XMLHttpRequest' \
  -d '{"email":"you@example.com","password":"••••••••"}'
```

## Repository layout

```
server/            Express API, ingestion adapters, SQL migrations
src/               React client (pages, components, i18n, styles)
tests/             Node test runner unit tests
legacy-qissa/      Previous unrelated Qissa wa Ibrah studio, kept for reference
```
