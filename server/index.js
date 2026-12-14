import express from 'express'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { pool } from './db.js'
import authRoutes from './routes/auth.js'
import googleRoutes from './routes/google.js'
import settingsRoutes from './routes/settings.js'
import sourceRoutes from './routes/sources.js'
import projectRoutes from './routes/projects.js'
import clipRoutes from './routes/clips.js'
import { ensureStorage } from './ingest/media.js'
import { csrfGuard, rateLimit, securityHeaders } from './security.js'

const run = promisify(execFile)
const app = express()
const port = Number(process.env.PORT || 8000)

app.disable('x-powered-by')
app.disable('etag')

// Hardening headers, CSRF protection for cookie-authenticated writes, and a
// global request ceiling applied before any body is read.
app.use(securityHeaders)
app.use('/api', csrfGuard)
app.use('/api', rateLimit({ name: 'global', windowMs: 60_000, max: 300 }))

app.use(express.json({ limit: '256kb' }))

// Minimal cookie parsing so the session cookie needs no extra dependency.
app.use((req, _res, next) => {
  const header = req.headers.cookie
  const cookies = {}
  if (header) {
    for (const part of header.split(';')) {
      const idx = part.indexOf('=')
      if (idx > -1) cookies[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim())
    }
  }
  req.cookies = cookies
  next()
})

app.get('/api/health', async (_req, res) => {
  try {
    await pool.query('select 1')
    await run('ffprobe', ['-version'], { timeout: 5000 })
    res.json({ ok: true, service: 'clipora-ai', db: true, ffprobe: true })
  } catch (err) {
    // Never echo internal error details to an unauthenticated caller.
    console.error('[api] health check failed', err)
    res.status(503).json({ ok: false, service: 'clipora-ai' })
  }
})

app.use('/api/auth/google', googleRoutes)
app.use('/api/auth', authRoutes)
app.use('/api/settings', settingsRoutes)
app.use('/api/sources', sourceRoutes)
app.use('/api/projects/:id/clips', clipRoutes)
app.use('/api/projects', projectRoutes)

app.use((err, _req, res, _next) => {
  if (res.headersSent) return
  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'INVALID_JSON' })
  }
  if (err?.type === 'entity.too.large') {
    return res.status(413).json({ error: 'PAYLOAD_TOO_LARGE' })
  }
  console.error('[api] unhandled error', err)
  res.status(500).json({ error: 'INTERNAL_ERROR' })
})

await ensureStorage()

app.listen(port, '0.0.0.0', () => {
  console.log(`[clipora] API listening on 0.0.0.0:${port}`)
})
