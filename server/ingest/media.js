import { execFile } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import path from 'node:path'
import { promisify } from 'node:util'
import { IngestError } from './url.js'
import { ERROR_CODES } from '../states.js'

const run = promisify(execFile)

export const STORAGE_DIR = path.resolve(process.env.STORAGE_DIR || '.data')
export const UPLOAD_DIR = path.join(STORAGE_DIR, 'uploads')
export const TEMP_DIR = path.join(STORAGE_DIR, 'tmp')
export const THUMB_DIR = path.join(STORAGE_DIR, 'thumbnails')

export async function ensureStorage() {
  await Promise.all([
    fsp.mkdir(UPLOAD_DIR, { recursive: true }),
    fsp.mkdir(TEMP_DIR, { recursive: true }),
    fsp.mkdir(THUMB_DIR, { recursive: true }),
  ])
}

export function mimeFromName(name) {
  const ext = path.extname(name || '').toLowerCase()
  const map = {
    '.mp4': 'video/mp4',
    '.m4v': 'video/x-m4v',
    '.mov': 'video/quicktime',
    '.webm': 'video/webm',
    '.mkv': 'video/x-matroska',
    '.avi': 'video/x-msvideo',
    '.mpeg': 'video/mpeg',
    '.mpg': 'video/mpeg',
    '.ogv': 'video/ogg',
  }
  return map[ext] || 'application/octet-stream'
}

/**
 * Verify real media with ffprobe: container/duration plus stream inventory.
 * A file that ffprobe cannot read is not a video and must not be imported.
 */
export async function probeMedia(filePath) {
  let parsed
  try {
    const { stdout } = await run(
      'ffprobe',
      [
        '-v',
        'error',
        '-print_format',
        'json',
        '-show_format',
        '-show_streams',
        filePath,
      ],
      { timeout: 60000, maxBuffer: 8 * 1024 * 1024 },
    )
    parsed = JSON.parse(stdout)
  } catch {
    throw new IngestError(ERROR_CODES.UNVERIFIABLE_MEDIA)
  }

  const streams = Array.isArray(parsed.streams) ? parsed.streams : []
  const video = streams.find((s) => s.codec_type === 'video')
  const audio = streams.find((s) => s.codec_type === 'audio')
  if (!video) throw new IngestError(ERROR_CODES.NO_VIDEO_STREAM)

  const duration = Number(parsed.format?.duration || video.duration || 0)
  if (!Number.isFinite(duration) || duration <= 0) {
    throw new IngestError(ERROR_CODES.UNVERIFIABLE_MEDIA)
  }

  return {
    durationSec: duration,
    streams: {
      video: {
        codec: video.codec_name,
        width: video.width,
        height: video.height,
        fps: video.avg_frame_rate,
      },
      audio: audio ? { codec: audio.codec_name, channels: audio.channels } : null,
    },
    formatName: parsed.format?.format_name || null,
  }
}

export async function sha256File(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256')
    const stream = fs.createReadStream(filePath)
    stream.on('data', (chunk) => hash.update(chunk))
    stream.on('error', reject)
    stream.on('end', () => resolve(hash.digest('hex')))
  })
}

/** Extract a single frame thumbnail from the verified source. */
export async function makeThumbnail(filePath, projectId) {
  const out = path.join(THUMB_DIR, `${projectId}.jpg`)
  try {
    await run(
      'ffmpeg',
      ['-y', '-ss', '1', '-i', filePath, '-frames:v', '1', '-vf', 'scale=640:-2', out],
      { timeout: 60000 },
    )
    return `thumbnails/${projectId}.jpg`
  } catch {
    return null
  }
}

export function storagePath(key) {
  return path.join(STORAGE_DIR, key)
}
