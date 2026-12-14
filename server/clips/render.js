import { execFile } from 'node:child_process'
import fsp from 'node:fs/promises'
import path from 'node:path'
import { promisify } from 'node:util'
import { probeMedia } from '../ingest/media.js'

const run = promisify(execFile)

// Output profiles (spec §10). Heights are 1080-class; 16:9 is 1920x1080.
export const ASPECT_PROFILES = {
  '9:16': { width: 1080, height: 1920 },
  '16:9': { width: 1920, height: 1080 },
  '1:1': { width: 1080, height: 1080 },
  '4:5': { width: 1080, height: 1350 },
}

export const MAX_CLIP_SECONDS = 180
export const MIN_CLIP_SECONDS = 1

export class RenderError extends Error {
  constructor(code, message) {
    super(message || code)
    this.code = code
  }
}

/** Validate user-controlled clip parameters before they reach FFmpeg. */
export function validateClipRequest({ start, end, aspect, cropX = 0.5, cropY = 0.5 }, sourceDuration) {
  const profile = ASPECT_PROFILES[aspect]
  if (!profile) throw new RenderError('INVALID_ASPECT', 'Unsupported aspect ratio.')
  for (const n of [start, end, cropX, cropY]) {
    if (typeof n !== 'number' || !Number.isFinite(n)) {
      throw new RenderError('INVALID_RANGE', 'Start, end and crop must be numbers.')
    }
  }
  if (start < 0 || end <= start) throw new RenderError('INVALID_RANGE', 'End must be after start.')
  if (end > sourceDuration + 0.05) {
    throw new RenderError('RANGE_OUTSIDE_SOURCE', 'The clip extends past the end of the source.')
  }
  const length = end - start
  if (length < MIN_CLIP_SECONDS || length > MAX_CLIP_SECONDS) {
    throw new RenderError(
      'INVALID_DURATION',
      `Clip length must be between ${MIN_CLIP_SECONDS} and ${MAX_CLIP_SECONDS} seconds.`,
    )
  }
  if (cropX < 0 || cropX > 1 || cropY < 0 || cropY > 1) {
    throw new RenderError('INVALID_CROP', 'Crop position must be between 0 and 1.')
  }
  return { profile, length }
}

/**
 * FFmpeg argument list (never a shell string, so no user text is interpreted).
 * The source is only read; output goes to a separate file.
 */
export function buildRenderArgs({ input, output, start, end, aspect, cropX = 0.5, cropY = 0.5 }) {
  const { width, height } = ASPECT_PROFILES[aspect]
  const filter =
    `scale=${width}:${height}:force_original_aspect_ratio=increase,` +
    `crop=${width}:${height}:(iw-${width})*${cropX}:(ih-${height})*${cropY},setsar=1`
  return [
    '-y',
    '-ss', String(start),
    '-i', input,
    '-t', String(end - start),
    '-map', '0:v:0',
    '-map', '0:a:0?',
    '-vf', filter,
    '-c:v', 'libx264',
    '-preset', 'veryfast',
    '-crf', '21',
    '-pix_fmt', 'yuv420p',
    '-c:a', 'aac',
    '-b:a', '128k',
    '-movflags', '+faststart',
    output,
  ]
}

/** Render, then verify the output is a playable MP4 of the requested shape. */
export async function renderClip({ input, output, start, end, aspect, cropX, cropY, sourceHasAudio }) {
  await fsp.mkdir(path.dirname(output), { recursive: true })
  const args = buildRenderArgs({ input, output, start, end, aspect, cropX, cropY })
  try {
    await run('ffmpeg', args, { timeout: 10 * 60 * 1000, maxBuffer: 4 * 1024 * 1024 })
  } catch (err) {
    await fsp.rm(output, { force: true })
    throw new RenderError('RENDER_FAILED', 'FFmpeg could not render this clip.')
  }

  let info
  try {
    info = await probeMedia(output)
  } catch {
    await fsp.rm(output, { force: true })
    throw new RenderError('OUTPUT_UNVERIFIABLE', 'The rendered file could not be verified.')
  }
  const { width, height } = ASPECT_PROFILES[aspect]
  const expected = end - start
  const problems = []
  if (info.streams.video.width !== width || info.streams.video.height !== height) {
    problems.push('dimensions')
  }
  if (Math.abs(info.durationSec - expected) > 1.5) problems.push('duration')
  if (sourceHasAudio && !info.streams.audio) problems.push('audio')
  if (problems.length) {
    await fsp.rm(output, { force: true })
    throw new RenderError('OUTPUT_FAILED_VERIFICATION', `Output failed verification: ${problems.join(', ')}.`)
  }
  const stat = await fsp.stat(output)
  return { durationSec: info.durationSec, width, height, sizeBytes: stat.size, hasAudio: !!info.streams.audio }
}
