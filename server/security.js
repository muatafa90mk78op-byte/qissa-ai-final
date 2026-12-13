// Central security middleware: hardened response headers, CSRF protection for
// cookie-authenticated state changes, and in-memory rate limiting.
//
// Everything here is dependency-free on purpose: the API runs from a bind-mounted
// source tree, so pulling in helmet/express-rate-limit would mean rebuilding the
// dependency volume just to serve headers.

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])
const CSRF_HEADER = 'x-requested-with'
const CSRF_VALUE = 'XMLHttpRequest'

export function forwardedProto(req) {
  const value = String(req.headers?.['x-forwarded-proto'] || '')
  return value.split(',')[0].trim().toLowerCase()
}

export function isHttps(req) {
  return forwardedProto(req) === 'https' || req.secure === true
}

/** Stable client identifier for rate limiting (never trusts client-supplied IPs). */
export function clientAddress(req) {
  const address = req.socket?.remoteAddress || req.ip || 'unknown'
  return String(address).replace(/^::ffff:/, '')
}

export function securityHeaders(req, res, next) {
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('X-Frame-Options', 'DENY')
  res.setHeader('Referrer-Policy', 'no-referrer')
  res.setHeader('X-DNS-Prefetch-Control', 'off')
  res.setHeader('X-Permitted-Cross-Domain-Policies', 'none')
  res.setHeader('Origin-Agent-Cluster', '?1')
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin')
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()')
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  )
  // API responses carry account data and media; never let a proxy cache them.
  res.setHeader('Cache-Control', 'no-store')
  if (isHttps(req)) {
    res.setHeader('Strict-Transport-Security', 'max-age=15552000; includeSubDomains')
  }
  next()
}

/**
 * Cross-site request forgery guard for the cookie-authenticated API.
 *
 * A custom header cannot be attached by a cross-origin HTML form or a plain
 * cross-origin fetch (that would require a CORS preflight this API never grants),
 * so requiring it blocks forged state changes without an origin allowlist — which
 * would be fragile behind the preview proxy that rewrites the Host header.
 */
export function csrfGuard(req, res, next) {
  if (SAFE_METHODS.has(req.method)) return next()
  if (req.get(CSRF_HEADER) !== CSRF_VALUE) {
    return res.status(403).json({ error: 'CSRF_REJECTED' })
  }
  const origin = req.get('origin')
  if (origin === 'null') return res.status(403).json({ error: 'CSRF_REJECTED' })
  next()
}

/**
 * Fixed-window, in-memory rate limiter. One instance per protected surface so
 * the windows do not interfere. Counts are keyed on the socket address by
 * default; callers may add identity (e.g. the submitted email) to the key.
 */
export function rateLimit({
  name = 'default',
  windowMs = 60_000,
  max = 60,
  key = clientAddress,
  message = 'RATE_LIMITED',
} = {}) {
  const buckets = new Map()
  const sweeper = setInterval(() => {
    const now = Date.now()
    for (const [bucketKey, entry] of buckets) {
      if (entry.resetAt <= now) buckets.delete(bucketKey)
    }
  }, Math.min(windowMs, 60_000))
  sweeper.unref?.()

  return function rateLimiter(req, res, next) {
    const now = Date.now()
    const id = `${name}:${key(req)}`
    let entry = buckets.get(id)
    if (!entry || entry.resetAt <= now) {
      if (buckets.size > 10_000) buckets.clear()
      entry = { count: 0, resetAt: now + windowMs }
      buckets.set(id, entry)
    }
    entry.count += 1

    res.setHeader('X-RateLimit-Limit', String(max))
    res.setHeader('X-RateLimit-Remaining', String(Math.max(0, max - entry.count)))
    if (entry.count > max) {
      res.setHeader('Retry-After', String(Math.max(1, Math.ceil((entry.resetAt - now) / 1000))))
      return res.status(429).json({ error: message })
    }
    next()
  }
}
