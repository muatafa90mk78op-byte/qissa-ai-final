import express from 'express'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { pool } from './db.js'
import authRoutes from './routes/auth.js'
import settingsRoutes from './routes/settings.js'
import sourceRoutes from './routes/sources.js'
import projectRoutes from './routes/projects.js'
import { ensureStorage } from './ingest/media.js'

const run = promisify(execFile)
const app = express()
const port = Number(process.env.PORT || 8000)

app.disable('x-powered-by')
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
    res.status(503).json({ ok: false, error: String(err.message || err) })
  }
})

app.use('/api/auth', authRoutes)
app.use('/api/settings', settingsRoutes)
app.use('/api/sources', sourceRoutes)
app.use('/api/projects', projectRoutes)

app.use((err, _req, res, _next) => {
  console.error('[api] unhandled error', err)
  if (res.headersSent) return
  res.status(500).json({ error: 'INTERNAL_ERROR' })
})

await ensureStorage()

app.listen(port, '0.0.0.0', () => {
  console.log(`[clipora] API listening on 0.0.0.0:${port}`)
})
