import crypto from 'node:crypto'
import fsp from 'node:fs/promises'
import fs from 'node:fs'
import path from 'node:path'
import express from 'express'
import multer from 'multer'
import { query } from '../db.js'
import { requireUser } from '../auth.js'
import { ERROR_CODES, ERROR_MESSAGES, STATES } from '../states.js'
import {
  downloadDirectMedia,
  classifyUrl,
  IngestError,
  probeDirectMedia,
} from '../ingest/url.js'
import { fetchYouTubeMetadata } from '../ingest/youtube.js'
import { completeJob, createJob, failJob, transition } from '../ingest/jobs.js'
import {
  TEMP_DIR,
  UPLOAD_DIR,
  makeThumbnail,
  mimeFromName,
  probeMedia,
  sha256File,
  storagePath,
} from '../ingest/media.js'

const router = express.Router()
const maxUploadBytes = Number(process.env.MAX_UPLOAD_BYTES || 1024 * 1024 * 1024)
const maxRemoteBytes = Number(process.env.MAX_REMOTE_BYTES || 1024 * 1024 * 1024)

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, TEMP_DIR),
    filename: (_req, _file, cb) => cb(null, `${crypto.randomUUID()}.upload`),
  }),
  limits: { fileSize: maxUploadBytes, files: 1 },
})

const ASPECTS = new Set(['9:16', '16:9', '1:1', '4:5'])
const CAPTION_STYLES = new Set(['bold', 'clean', 'minimal'])
const LANGS = new Set(['auto', 'en', 'ar'])

function sanitizeSettings(input = {}) {
  const clipCount = Number(input.clipCount)
  const targetDuration = Number(input.targetDuration)
  return {
    clipCount: Number.isFinite(clipCount) ? Math.min(10, Math.max(1, Math.round(clipCount))) : 4,
    targetDuration: [15, 30, 45, 60, 90].includes(targetDuration) ? targetDuration : 30,
    language: LANGS.has(input.language) ? input.language : 'auto',
    aspectRatio: ASPECTS.has(input.aspectRatio) ? input.aspectRatio : '9:16',
    captionStyle: CAPTION_STYLES.has(input.captionStyle) ? input.captionStyle : 'bold',
    topic: String(input.topic || '').slice(0, 500),
  }
}

function parseSettings(raw) {
  if (!raw) return {}
  if (typeof raw === 'object') return raw
  try {
    return JSON.parse(raw)
  } catch {
    return {}
  }
}

function serialize(row, asset, job, events) {
  if (!row) return null
  return {
    id: row.id,
    title: row.title,
    sourceType: row.source_type,
    sourceName: row.source_name,
    sourceUrl: row.source_url,
    sourceProvider: row.source_provider,
    state: row.state,
    errorCode: row.error_code,
    errorMessage: row.error_message,
    durationSec: row.duration_sec === null ? null : Number(row.duration_sec),
    settings: row.settings || {},
    metadata: row.metadata || {},
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    thumbnailUrl: row.thumbnail_key ? `/api/projects/${row.id}/thumbnail` : null,
    mediaUrl: asset?.verified ? `/api/projects/${row.id}/media` : null,
    asset: asset
      ? {
          verified: asset.verified,
          mimeType: asset.mime_type,
          sizeBytes: asset.size_bytes === null ? null : Number(asset.size_bytes),
          sha256: asset.sha256,
          durationSec: asset.duration_sec === null ? null : Number(asset.duration_sec),
          streams: asset.streams,
        }
      : null,
    job: job
      ? {
          id: job.id,
          step: job.step,
          status: job.status,
          errorCode: job.error_code,
          message: job.message,
          events: (events || []).map((e) => ({
            state: e.state,
            message: e.message,
            createdAt: e.created_at,
          })),
        }
      : null,
  }
}

async function loadProject(userId, projectId) {
  const { rows } = await query('select * from projects where id = $1 and user_id = $2', [
    projectId,
    userId,
  ])
  const project = rows[0]
  if (!project) return null
  const [asset, job] = await Promise.all([
    query('select * from assets where project_id = $1 order by created_at desc limit 1', [projectId]),
    query('select * from jobs where project_id = $1 order by created_at desc limit 1', [projectId]),
  ])
  const events = job.rows[0]
    ? await query('select * from job_events where job_id = $1 order by created_at asc', [
        job.rows[0].id,
      ])
    : { rows: [] }
  return serialize(project, asset.rows[0], job.rows[0], events.rows)
}

async function createProjectRow(userId, fields) {
  const { rows } = await query(
    `insert into projects (user_id, title, source_type, source_url, source_name, source_provider, state, settings, metadata)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9) returning *`,
    [
      userId,
      fields.title,
      fields.sourceType,
      fields.sourceUrl || null,
      fields.sourceName || null,
      fields.sourceProvider || null,
      STATES.CREATED,
      JSON.stringify(fields.settings || {}),
      JSON.stringify(fields.metadata || {}),
    ],
  )
  return rows[0]
}

/**
 * Verify a local media file, store it privately, and mark the project ready.
 * Shared by upload and direct-URL import paths.
 */
async function verifyAndStore({ projectId, job, filePath, originalName, cleanup }) {
  await transition({
    job,
    projectId,
    state: STATES.IMPORTING,
    message: 'Moving the received file into private storage.',
  })

  const ext = path.extname(originalName || '').toLowerCase() || '.mp4'
  const key = `uploads/${projectId}/source${ext}`
  const finalPath = storagePath(key)
  await fsp.mkdir(path.dirname(finalPath), { recursive: true })
  await fsp.rename(filePath, finalPath)

  await transition({
    job,
    projectId,
    state: STATES.VERIFYING_MEDIA,
    message: 'Verifying the media file, streams and checksum.',
  })

  let probed
  try {
    probed = await probeMedia(finalPath)
  } catch (err) {
    await fsp.rm(finalPath, { force: true })
    if (cleanup) await cleanup()
    throw err
  }

  const [sha256, stat, thumbnailKey] = await Promise.all([
    sha256File(finalPath),
    fsp.stat(finalPath),
    makeThumbnail(finalPath, projectId),
  ])

  await query(
    `insert into assets (project_id, storage_key, sha256, mime_type, size_bytes, duration_sec, streams, verified)
     values ($1, $2, $3, $4, $5, $6, $7, true)`,
    [
      projectId,
      key,
      sha256,
      mimeFromName(originalName),
      stat.size,
      probed.durationSec,
      JSON.stringify(probed.streams),
    ],
  )
  await query(
    'update projects set duration_sec = $2, thumbnail_key = $3, source_name = coalesce(source_name, $4), updated_at = now() where id = $1',
    [projectId, probed.durationSec, thumbnailKey, originalName],
  )

  await completeJob({
    job,
    projectId,
    state: STATES.READY_FOR_PROCESSING,
    message: 'Media verified and stored. Ready for transcription and highlight analysis.',
  })

  return probed
}

function failFromError(job, projectId, err) {
  if (err instanceof IngestError) {
    return failJob({
      job,
      projectId,
      code: err.code,
      message: ERROR_MESSAGES[err.code] || err.message,
    })
  }
  console.error('[projects] ingestion failed', err)
  return failJob({
    job,
    projectId,
    code: ERROR_CODES.INTERNAL_ERROR,
    message: ERROR_MESSAGES[ERROR_CODES.INTERNAL_ERROR],
  })
}

router.get('/', requireUser, async (req, res) => {
  const search = String(req.query.q || '').trim()
  const sort = ['newest', 'oldest', 'title'].includes(req.query.sort) ? req.query.sort : 'newest'
  const order =
    sort === 'oldest'
      ? 'p.created_at asc'
      : sort === 'title'
        ? 'p.title asc'
        : 'p.created_at desc'

  const { rows } = await query(
    `select p.*, (select count(*) from assets a where a.project_id = p.id and a.verified) as asset_count
     from projects p
     where p.user_id = $1 and ($2 = '' or p.title ilike '%' || $2 || '%')
     order by ${order}`,
    [req.user.id, search],
  )

  res.json({
    projects: rows.map((row) => ({
      id: row.id,
      title: row.title,
      sourceType: row.source_type,
      sourceProvider: row.source_provider,
      state: row.state,
      errorCode: row.error_code,
      durationSec: row.duration_sec === null ? null : Number(row.duration_sec),
      clipCount: 0,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      thumbnailUrl: row.thumbnail_key ? `/api/projects/${row.id}/thumbnail` : null,
      hasVerifiedAsset: Number(row.asset_count) > 0,
    })),
  })
})

router.get('/usage', requireUser, async (req, res) => {
  const { rows } = await query(
    `select count(distinct p.id) as projects, coalesce(sum(a.size_bytes), 0) as bytes
     from projects p left join assets a on a.project_id = p.id and a.verified
     where p.user_id = $1`,
    [req.user.id],
  )
  res.json({ projects: Number(rows[0].projects), storageBytes: Number(rows[0].bytes) })
})

router.post('/upload', requireUser, upload.single('file'), async (req, res, next) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: ERROR_CODES.EMPTY_FILE, message: ERROR_MESSAGES[ERROR_CODES.EMPTY_FILE] })
    }
    const originalName = req.file.originalname || 'upload.mp4'
    const settings = sanitizeSettings(parseSettings(req.body?.settings))
    const title = String(req.body?.title || path.parse(originalName).name || 'Untitled project').slice(0, 160)

    const project = await createProjectRow(req.user.id, {
      title,
      sourceType: 'upload',
      sourceName: originalName,
      sourceProvider: 'local',
      settings,
    })
    const job = await createJob(project.id, 'Upload received.')

    await transition({
      job,
      projectId: project.id,
      state: STATES.VALIDATING_SOURCE,
      message: 'Validating the uploaded file.',
    })

    if (req.file.size === 0) {
      await failJob({
        job,
        projectId: project.id,
        code: ERROR_CODES.EMPTY_FILE,
        message: ERROR_MESSAGES[ERROR_CODES.EMPTY_FILE],
      })
      return res.status(422).json(await loadProject(req.user.id, project.id))
    }

    try {
      await verifyAndStore({
        projectId: project.id,
        job,
        filePath: req.file.path,
        originalName,
      })
    } catch (err) {
      await fsp.rm(req.file.path, { force: true })
      await failFromError(job, project.id, err)
      return res.status(422).json(await loadProject(req.user.id, project.id))
    }

    res.status(201).json(await loadProject(req.user.id, project.id))
  } catch (err) {
    next(err)
  }
})

router.post('/link', requireUser, async (req, res, next) => {
  const raw = String(req.body?.url || '').trim()
  const settings = sanitizeSettings(req.body?.settings)
  let project
  let job
  try {
    const { provider, url } = classifyUrl(raw)
    const settingsForProject = settings

    if (provider === 'youtube') {
      const metadata = await fetchYouTubeMetadata(url.toString())
      project = await createProjectRow(req.user.id, {
        title: String(metadata.title || 'YouTube source').slice(0, 160),
        sourceType: 'url',
        sourceUrl: url.toString(),
        sourceProvider: 'youtube',
        settings: settingsForProject,
        metadata,
      })
      job = await createJob(project.id, 'Link received.')
      await transition({
        job,
        projectId: project.id,
        state: STATES.VALIDATING_SOURCE,
        message: 'Checking what this link provides.',
      })
      await transition({
        job,
        projectId: project.id,
        state: STATES.METADATA_ONLY,
        message: ERROR_MESSAGES[ERROR_CODES.YOUTUBE_METADATA_ONLY],
        errorCode: ERROR_CODES.YOUTUBE_METADATA_ONLY,
        status: 'completed',
      })
      return res.status(200).json(await loadProject(req.user.id, project.id))
    }

    if (provider === 'google_drive') {
      project = await createProjectRow(req.user.id, {
        title: 'Google Drive source',
        sourceType: 'url',
        sourceUrl: url.toString(),
        sourceProvider: 'google_drive',
        settings: settingsForProject,
      })
      job = await createJob(project.id, 'Link received.')
      await failJob({
        job,
        projectId: project.id,
        code: ERROR_CODES.GDRIVE_AUTH_REQUIRED,
        message: ERROR_MESSAGES[ERROR_CODES.GDRIVE_AUTH_REQUIRED],
      })
      return res.status(422).json(await loadProject(req.user.id, project.id))
    }

    project = await createProjectRow(req.user.id, {
      title: String(req.body?.title || new URL(url).pathname.split('/').pop() || 'Video link').slice(0, 160),
      sourceType: 'url',
      sourceUrl: url.toString(),
      sourceProvider: 'direct',
      settings: settingsForProject,
    })
    job = await createJob(project.id, 'Link received.')

    await transition({
      job,
      projectId: project.id,
      state: STATES.VALIDATING_SOURCE,
      message: 'Probing the link for an authorized video stream.',
    })

    let probe
    try {
      probe = await probeDirectMedia(url, { maxBytes: maxRemoteBytes })
    } catch (err) {
      await failFromError(job, project.id, err)
      return res.status(422).json(await loadProject(req.user.id, project.id))
    }

    await transition({
      job,
      projectId: project.id,
      state: STATES.IMPORTING,
      message: `Downloading the media file (${probe.sizeBytes} bytes).`,
    })

    const tempPath = path.join(TEMP_DIR, `${crypto.randomUUID()}.download`)
    try {
      await downloadDirectMedia(probe.finalUrl, tempPath, { maxBytes: maxRemoteBytes })
      const nameFromUrl = decodeURIComponent(new URL(probe.finalUrl).pathname.split('/').pop() || 'source.mp4')
      await verifyAndStore({
        projectId: project.id,
        job,
        filePath: tempPath,
        originalName: nameFromUrl,
      })
    } catch (err) {
      await fsp.rm(tempPath, { force: true })
      await failFromError(job, project.id, err)
      return res.status(422).json(await loadProject(req.user.id, project.id))
    }

    res.status(201).json(await loadProject(req.user.id, project.id))
  } catch (err) {
    if (err instanceof IngestError) {
      if (!project) {
        return res.status(400).json({ error: err.code, message: ERROR_MESSAGES[err.code] })
      }
      if (job) await failFromError(job, project.id, err)
      return res.status(422).json(await loadProject(req.user.id, project.id))
    }
    next(err)
  }
})

router.get('/:id', requireUser, async (req, res) => {
  const project = await loadProject(req.user.id, req.params.id)
  if (!project) return res.status(404).json({ error: 'NOT_FOUND' })
  res.json(project)
})

router.delete('/:id', requireUser, async (req, res) => {
  const project = await loadProject(req.user.id, req.params.id)
  if (!project) return res.status(404).json({ error: 'NOT_FOUND' })
  await query('delete from projects where id = $1 and user_id = $2', [req.params.id, req.user.id])
  await fsp.rm(path.join(UPLOAD_DIR, req.params.id), { recursive: true, force: true })
  await fsp.rm(path.join(storagePath('thumbnails'), `${req.params.id}.jpg`), { force: true })
  await query('insert into audit_events (user_id, action, detail) values ($1, $2, $3)', [
    req.user.id,
    'project.deleted',
    JSON.stringify({ projectId: req.params.id }),
  ])
  res.json({ ok: true })
})

router.get('/:id/media', requireUser, async (req, res) => {
  const project = await loadProject(req.user.id, req.params.id)
  if (!project?.asset?.verified) return res.status(404).json({ error: 'NOT_FOUND' })
  const { rows } = await query(
    'select storage_key from assets where project_id = $1 and verified order by created_at desc limit 1',
    [req.params.id],
  )
  const filePath = storagePath(rows[0].storage_key)
  let stat
  try {
    stat = await fsp.stat(filePath)
  } catch {
    return res.status(404).json({ error: 'NOT_FOUND' })
  }

  const mime = project.asset.mimeType || 'video/mp4'
  const range = req.headers.range
  if (!range) {
    res.writeHead(200, {
      'Content-Type': mime,
      'Content-Length': stat.size,
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'private, no-store',
    })
    return fs.createReadStream(filePath).pipe(res)
  }

  const match = /bytes=(\d*)-(\d*)/.exec(range)
  const start = match?.[1] ? Number(match[1]) : 0
  const end = match?.[2] ? Math.min(Number(match[2]), stat.size - 1) : stat.size - 1
  if (Number.isNaN(start) || start > end || start >= stat.size) {
    res.writeHead(416, { 'Content-Range': `bytes */${stat.size}` })
    return res.end()
  }
  res.writeHead(206, {
    'Content-Type': mime,
    'Content-Range': `bytes ${start}-${end}/${stat.size}`,
    'Content-Length': end - start + 1,
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'private, no-store',
  })
  fs.createReadStream(filePath, { start, end }).pipe(res)
})

router.get('/:id/thumbnail', requireUser, async (req, res) => {
  const { rows } = await query(
    'select thumbnail_key from projects where id = $1 and user_id = $2',
    [req.params.id, req.user.id],
  )
  if (!rows[0]?.thumbnail_key) return res.status(404).json({ error: 'NOT_FOUND' })
  const filePath = storagePath(rows[0].thumbnail_key)
  res.setHeader('Cache-Control', 'private, max-age=60')
  res.sendFile(filePath, (err) => {
    if (err && !res.headersSent) res.status(404).end()
  })
})

router.use(async (err, _req, res, _next) => {
  if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
    return res.status(413).json({
      error: ERROR_CODES.UPLOAD_TOO_LARGE,
      message: ERROR_MESSAGES[ERROR_CODES.UPLOAD_TOO_LARGE],
    })
  }
  console.error('[projects] unhandled', err)
  res.status(500).json({ error: ERROR_CODES.INTERNAL_ERROR })
})

export default router
