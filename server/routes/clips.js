import fs from 'node:fs'
import fsp from 'node:fs/promises'
import path from 'node:path'
import express from 'express'
import { query } from '../db.js'
import { requireUser } from '../auth.js'
import { rateLimit } from '../security.js'
import { STATES } from '../states.js'
import { storagePath } from '../ingest/media.js'
import { RenderError, renderClip, validateClipRequest } from '../clips/render.js'

const router = express.Router({ mergeParams: true })

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const renderLimiter = rateLimit({ name: 'clip-render', windowMs: 60 * 60 * 1000, max: 40 })

// Rendering is CPU-bound: cap concurrent FFmpeg runs instead of queueing unbounded work.
const MAX_CONCURRENT_RENDERS = Number(process.env.MAX_CONCURRENT_RENDERS || 2)
let activeRenders = 0

function serialize(row) {
  return {
    id: row.id,
    projectId: row.project_id,
    title: row.title,
    startSec: row.start_sec,
    endSec: row.end_sec,
    aspect: row.aspect,
    cropX: row.crop_x,
    cropY: row.crop_y,
    origin: row.origin,
    // Null until a real analysis provides it; labelled an internal estimate in the UI.
    score: row.score,
    scoreBreakdown: row.score_breakdown,
    explanation: row.explanation,
    status: row.status,
    errorCode: row.error_code,
    sizeBytes: row.size_bytes == null ? null : Number(row.size_bytes),
    durationSec: row.duration_sec,
    createdAt: row.created_at,
  }
}

async function loadOwnedProject(req, res, next) {
  if (!UUID_RE.test(String(req.params.id))) return res.status(404).json({ error: 'NOT_FOUND' })
  const { rows } = await query('select id, state from projects where id = $1 and user_id = $2', [
    req.params.id,
    req.user.id,
  ])
  if (!rows[0]) return res.status(404).json({ error: 'NOT_FOUND' })
  req.project = rows[0]
  next()
}

router.use(requireUser, (req, res, next) => loadOwnedProject(req, res, next).catch(next))

router.get('/', async (req, res) => {
  const { rows } = await query('select * from clips where project_id = $1 order by created_at desc', [
    req.project.id,
  ])
  res.json({ clips: rows.map(serialize) })
})

router.post('/', renderLimiter, async (req, res, next) => {
  const body = req.body || {}
  const title = String(body.title || '').trim().slice(0, 120) || 'Untitled clip'
  let clipId
  let activeSlot = false
  try {
    // No worker may touch a source that has not been verified (spec §06).
    if (req.project.state !== STATES.READY_FOR_PROCESSING) {
      return res.status(409).json({ error: 'SOURCE_NOT_READY' })
    }
    const assetRes = await query(
      'select storage_key, duration_sec, streams from assets where project_id = $1 and verified order by created_at desc limit 1',
      [req.project.id],
    )
    const asset = assetRes.rows[0]
    if (!asset) return res.status(409).json({ error: 'SOURCE_NOT_READY' })

    const request = {
      start: body.startSec,
      end: body.endSec,
      aspect: body.aspect,
      cropX: body.cropX ?? 0.5,
      cropY: body.cropY ?? 0.5,
    }
    validateClipRequest(request, asset.duration_sec)

    if (activeRenders >= MAX_CONCURRENT_RENDERS) {
      return res.status(429).json({ error: 'RENDER_BUSY' })
    }
    activeRenders += 1
    activeSlot = true

    const inserted = await query(
      `insert into clips (project_id, title, start_sec, end_sec, aspect, crop_x, crop_y)
       values ($1, $2, $3, $4, $5, $6, $7) returning *`,
      [req.project.id, title, request.start, request.end, request.aspect, request.cropX, request.cropY],
    )
    clipId = inserted.rows[0].id
    const key = `clips/${req.project.id}/${clipId}.mp4`

    try {
      const info = await renderClip({
        input: storagePath(asset.storage_key),
        output: storagePath(key),
        start: request.start,
        end: request.end,
        aspect: request.aspect,
        cropX: request.cropX,
        cropY: request.cropY,
        sourceHasAudio: !!asset.streams?.audio,
      })
      const done = await query(
        `update clips set status = 'COMPLETED', storage_key = $2, size_bytes = $3, duration_sec = $4, updated_at = now()
         where id = $1 returning *`,
        [clipId, key, info.sizeBytes, info.durationSec],
      )
      return res.status(201).json({ clip: serialize(done.rows[0]) })
    } catch (err) {
      const code = err instanceof RenderError ? err.code : 'RENDER_FAILED'
      const failed = await query(
        `update clips set status = 'FAILED', error_code = $2, updated_at = now() where id = $1 returning *`,
        [clipId, code],
      )
      return res.status(422).json({ error: code, clip: serialize(failed.rows[0]) })
    }
  } catch (err) {
    if (err instanceof RenderError) return res.status(400).json({ error: err.code, message: err.message })
    next(err)
  } finally {
    if (activeSlot) activeRenders -= 1
  }
})

async function loadClip(req, res) {
  if (!UUID_RE.test(String(req.params.clipId))) {
    res.status(404).json({ error: 'NOT_FOUND' })
    return null
  }
  const { rows } = await query('select * from clips where id = $1 and project_id = $2', [
    req.params.clipId,
    req.project.id,
  ])
  if (!rows[0]) {
    res.status(404).json({ error: 'NOT_FOUND' })
    return null
  }
  return rows[0]
}

router.get('/:clipId/file', async (req, res) => {
  const clip = await loadClip(req, res)
  if (!clip) return
  if (clip.status !== 'COMPLETED' || !clip.storage_key) return res.status(409).json({ error: 'CLIP_NOT_READY' })
  const filePath = storagePath(clip.storage_key)
  let stat
  try {
    stat = await fsp.stat(filePath)
  } catch {
    return res.status(404).json({ error: 'FILE_MISSING' })
  }
  const safeName = clip.title.replace(/[^\p{L}\p{N}_-]+/gu, '_').slice(0, 80) || 'clip'
  res.set({
    'Content-Type': 'video/mp4',
    'Content-Length': String(stat.size),
    'Content-Disposition': `${req.query.download ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(safeName)}.mp4`,
    'Cache-Control': 'private, no-store',
  })
  const stream = fs.createReadStream(filePath)
  stream.on('error', () => res.destroy())
  stream.pipe(res)
})

router.delete('/:clipId', async (req, res) => {
  const clip = await loadClip(req, res)
  if (!clip) return
  await query('delete from clips where id = $1', [clip.id])
  if (clip.storage_key) await fsp.rm(storagePath(clip.storage_key), { force: true })
  res.json({ ok: true })
})

export default router
