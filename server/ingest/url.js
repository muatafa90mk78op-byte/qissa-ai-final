import dns from 'node:dns/promises'
import net from 'node:net'
import { ERROR_CODES } from '../states.js'

const YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtu.be',
])

const PRIVATE_RANGES = [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['224.0.0.0', 4],
]

function ipv4ToInt(ip) {
  return ip.split('.').reduce((acc, part) => (acc << 8) + Number(part), 0) >>> 0
}

function isPrivateIpv4(ip) {
  const value = ipv4ToInt(ip)
  return PRIVATE_RANGES.some(([base, bits]) => {
    const mask = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0
    return (value & mask) === (ipv4ToInt(base) & mask)
  })
}

function isPrivateIpv6(ip) {
  const lower = ip.toLowerCase()
  return (
    lower === '::1' ||
    lower === '::' ||
    lower.startsWith('fc') ||
    lower.startsWith('fd') ||
    lower.startsWith('fe80') ||
    lower.startsWith('::ffff:127.') ||
    lower.startsWith('::ffff:10.') ||
    lower.startsWith('::ffff:192.168.')
  )
}

export function isPrivateAddress(ip) {
  const version = net.isIP(ip)
  if (version === 4) return isPrivateIpv4(ip)
  if (version === 6) return isPrivateIpv6(ip)
  return true
}

export class IngestError extends Error {
  constructor(code, message) {
    super(message || code)
    this.code = code
  }
}

export function classifyUrl(raw) {
  let url
  try {
    url = new URL(String(raw || '').trim())
  } catch {
    throw new IngestError(ERROR_CODES.INVALID_URL)
  }
  if (!['http:', 'https:'].includes(url.protocol)) {
    throw new IngestError(ERROR_CODES.INVALID_URL)
  }
  const host = url.hostname.toLowerCase()
  if (YOUTUBE_HOSTS.has(host)) return { provider: 'youtube', url }
  if (host === 'drive.google.com' || host === 'docs.google.com') {
    return { provider: 'google_drive', url }
  }
  return { provider: 'direct', url }
}

// Reject hostnames that resolve to private / loopback / link-local addresses so a
// user-supplied link cannot make the backend fetch internal services.
export async function assertPublicHost(hostname) {
  if (net.isIP(hostname)) {
    if (isPrivateAddress(hostname)) throw new IngestError(ERROR_CODES.PRIVATE_NETWORK_BLOCKED)
    return
  }
  if (/^(localhost|.*\.local|.*\.internal)$/i.test(hostname)) {
    throw new IngestError(ERROR_CODES.PRIVATE_NETWORK_BLOCKED)
  }
  let records
  try {
    records = await dns.lookup(hostname, { all: true })
  } catch {
    throw new IngestError(ERROR_CODES.UNREACHABLE_SOURCE)
  }
  if (!records.length || records.some((r) => isPrivateAddress(r.address))) {
    throw new IngestError(ERROR_CODES.PRIVATE_NETWORK_BLOCKED)
  }
}

const VIDEO_EXT = /\.(mp4|m4v|mov|webm|mkv|avi|mpeg|mpg|ogv)$/i

function isVideoContentType(contentType) {
  return /^video\//i.test(contentType || '')
}

/**
 * Probe a direct media URL without downloading it. Follows redirects manually so
 * every hop is re-validated against the private-network guard.
 */
export async function probeDirectMedia(url, { maxBytes }) {
  let current = url
  for (let hop = 0; hop < 4; hop += 1) {
    await assertPublicHost(current.hostname)
    let res
    try {
      res = await fetch(current, {
        method: 'GET',
        headers: { Range: 'bytes=0-0', 'User-Agent': 'CLIPORA-AI/0.1 source-validator' },
        redirect: 'manual',
        signal: AbortSignal.timeout(20000),
      })
    } catch {
      throw new IngestError(ERROR_CODES.UNREACHABLE_SOURCE)
    }

    if ([301, 302, 303, 307, 308].includes(res.status)) {
      const location = res.headers.get('location')
      if (!location) throw new IngestError(ERROR_CODES.UNREACHABLE_SOURCE)
      current = new URL(location, current)
      if (!['http:', 'https:'].includes(current.protocol)) {
        throw new IngestError(ERROR_CODES.UNREACHABLE_SOURCE)
      }
      continue
    }

    if (res.status === 404 || res.status === 410) {
      throw new IngestError(ERROR_CODES.UNREACHABLE_SOURCE)
    }
    if (res.status >= 400 && res.status !== 416) {
      throw new IngestError(ERROR_CODES.UNREACHABLE_SOURCE)
    }

    const contentType = res.headers.get('content-type') || ''
    const contentRange = res.headers.get('content-range') || ''
    const rangeTotal = contentRange.match(/\/(\d+)$/)?.[1]
    const contentLength = Number(res.headers.get('content-length') || 0)
    const size = rangeTotal ? Number(rangeTotal) : contentLength

    if (!isVideoContentType(contentType) && !(contentType === '' && VIDEO_EXT.test(current.pathname))) {
      throw new IngestError(ERROR_CODES.NOT_MEDIA)
    }
    if (!size) throw new IngestError(ERROR_CODES.EMPTY_FILE)
    if (size > maxBytes) throw new IngestError(ERROR_CODES.SOURCE_TOO_LARGE)

    return {
      finalUrl: current.toString(),
      contentType: contentType.split(';')[0].trim() || 'video/mp4',
      sizeBytes: size,
      acceptsRanges: Boolean(rangeTotal || res.headers.get('accept-ranges') === 'bytes'),
    }
  }
  throw new IngestError(ERROR_CODES.UNREACHABLE_SOURCE)
}

/**
 * Download a validated direct media URL to a local file, enforcing the byte cap
 * while streaming. Returns the stored byte size.
 */
export async function downloadDirectMedia(urlString, destPath, { maxBytes, onChunk }) {
  const url = new URL(urlString)
  await assertPublicHost(url.hostname)
  const res = await fetch(url, {
    headers: { 'User-Agent': 'CLIPORA-AI/0.1 source-importer' },
    redirect: 'manual',
    signal: AbortSignal.timeout(600000),
  })
  if (!res.ok || !res.body) throw new IngestError(ERROR_CODES.UNREACHABLE_SOURCE)
  const declared = Number(res.headers.get('content-length') || 0)
  if (declared && declared > maxBytes) throw new IngestError(ERROR_CODES.SOURCE_TOO_LARGE)

  const { createWriteStream } = await import('node:fs')
  const file = createWriteStream(destPath)
  let total = 0
  try {
    for await (const chunk of res.body) {
      total += chunk.length
      if (total > maxBytes) throw new IngestError(ERROR_CODES.SOURCE_TOO_LARGE)
      if (onChunk) onChunk(total)
      if (!file.write(chunk)) {
        await new Promise((resolve) => file.once('drain', resolve))
      }
    }
  } finally {
    await new Promise((resolve) => file.end(resolve))
  }
  return total
}
