import express from 'express'
import { requireUser } from '../auth.js'
import { classifyUrl, IngestError, probeDirectMedia } from '../ingest/url.js'
import { fetchYouTubeMetadata } from '../ingest/youtube.js'
import { rateLimit } from '../security.js'
import { ERROR_MESSAGES, ERROR_CODES } from '../states.js'

const router = express.Router()

const maxRemoteBytes = Number(process.env.MAX_REMOTE_BYTES || 1024 * 1024 * 1024)

// Each validation performs outbound DNS + HTTP requests, so cap how often one
// client can make the API fetch on its behalf.
const validateLimiter = rateLimit({ name: 'source-validate', windowMs: 60 * 1000, max: 30 })

/**
 * Classify a link before any project exists. This is the "source availability"
 * check the Create screen shows: metadata-only links never look importable.
 */
router.post('/validate', requireUser, validateLimiter, async (req, res) => {
  const raw = String(req.body?.url || '').trim()
  if (!raw) return res.status(400).json({ error: ERROR_CODES.INVALID_URL })

  try {
    const { provider, url } = classifyUrl(raw)

    if (provider === 'youtube') {
      const metadata = await fetchYouTubeMetadata(url.toString())
      return res.json({
        state: 'METADATA_ONLY',
        provider,
        metadata,
        code: ERROR_CODES.YOUTUBE_METADATA_ONLY,
        message: ERROR_MESSAGES[ERROR_CODES.YOUTUBE_METADATA_ONLY],
      })
    }

    if (provider === 'google_drive') {
      return res.json({
        state: 'IMPORT_FAILED',
        provider,
        code: ERROR_CODES.GDRIVE_AUTH_REQUIRED,
        message: ERROR_MESSAGES[ERROR_CODES.GDRIVE_AUTH_REQUIRED],
      })
    }

    const probe = await probeDirectMedia(url, { maxBytes: maxRemoteBytes })
    return res.json({
      state: 'MEDIA_AVAILABLE',
      provider,
      media: probe,
      message: 'A playable video stream was found at this link.',
    })
  } catch (err) {
    if (err instanceof IngestError) {
      return res.json({
        state: 'IMPORT_FAILED',
        provider: 'unknown',
        code: err.code,
        message: ERROR_MESSAGES[err.code] || err.message,
      })
    }
    console.error('[sources] validate failed', err)
    return res.status(500).json({ error: ERROR_CODES.INTERNAL_ERROR })
  }
})

export default router
