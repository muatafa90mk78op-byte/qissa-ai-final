import test from 'node:test'
import assert from 'node:assert/strict'
import { csrfGuard, rateLimit, securityHeaders } from '../server/security.js'

function mockResponse() {
  const headers = {}
  return {
    statusCode: 200,
    headers,
    setHeader(name, value) {
      headers[name.toLowerCase()] = String(value)
    },
    status(code) {
      this.statusCode = code
      return this
    },
    json(body) {
      this.body = body
      return this
    },
  }
}

function mockRequest(overrides = {}) {
  return {
    method: 'GET',
    headers: {},
    socket: { remoteAddress: '203.0.113.7' },
    get(name) {
      const value = this.headers[String(name).toLowerCase()]
      return Array.isArray(value) ? value[0] : value
    },
    ...overrides,
  }
}

test('security headers harden every response', () => {
  const res = mockResponse()
  securityHeaders(mockRequest(), res, () => {})
  assert.equal(res.headers['x-content-type-options'], 'nosniff')
  assert.equal(res.headers['x-frame-options'], 'DENY')
  assert.equal(res.headers['referrer-policy'], 'no-referrer')
  assert.equal(res.headers['cache-control'], 'no-store')
  assert.match(res.headers['content-security-policy'], /frame-ancestors 'none'/)
  assert.equal(res.headers['strict-transport-security'], undefined)
})

test('HSTS is only sent over https', () => {
  const res = mockResponse()
  const req = mockRequest({ headers: { 'x-forwarded-proto': 'https' } })
  securityHeaders(req, res, () => {})
  assert.match(res.headers['strict-transport-security'], /max-age=/)
})

test('CSRF guard lets safe methods through', () => {
  let called = false
  csrfGuard(mockRequest({ method: 'GET' }), mockResponse(), () => {
    called = true
  })
  assert.equal(called, true)
})

test('CSRF guard rejects state changes without the required header', () => {
  const res = mockResponse()
  csrfGuard(mockRequest({ method: 'POST' }), res, () => assert.fail('should not pass'))
  assert.equal(res.statusCode, 403)
  assert.equal(res.body.error, 'CSRF_REJECTED')
})

test('CSRF guard rejects a literal null origin', () => {
  const res = mockResponse()
  const req = mockRequest({
    method: 'DELETE',
    headers: { 'x-requested-with': 'XMLHttpRequest', origin: 'null' },
  })
  csrfGuard(req, res, () => assert.fail('should not pass'))
  assert.equal(res.statusCode, 403)
})

test('CSRF guard accepts a same-app request that carries the header', () => {
  let called = false
  const req = mockRequest({
    method: 'POST',
    headers: { 'x-requested-with': 'XMLHttpRequest', origin: 'https://3000-preview.example' },
  })
  csrfGuard(req, mockResponse(), () => {
    called = true
  })
  assert.equal(called, true)
})

test('rate limiter blocks once the window budget is spent', () => {
  const limiter = rateLimit({ name: 'test', windowMs: 60_000, max: 2 })
  const req = mockRequest()
  let passed = 0
  limiter(req, mockResponse(), () => {
    passed += 1
  })
  limiter(req, mockResponse(), () => {
    passed += 1
  })
  const res = mockResponse()
  limiter(req, res, () => assert.fail('third call must be blocked'))
  assert.equal(passed, 2)
  assert.equal(res.statusCode, 429)
  assert.equal(res.body.error, 'RATE_LIMITED')
  assert.ok(Number(res.headers['retry-after']) >= 1)
})

test('rate limiter tracks keys independently', () => {
  const limiter = rateLimit({
    name: 'per-key',
    windowMs: 60_000,
    max: 1,
    key: (req) => req.headers['x-account'] || 'anonymous',
  })
  let passed = 0
  limiter(mockRequest({ headers: { 'x-account': 'a' } }), mockResponse(), () => {
    passed += 1
  })
  limiter(mockRequest({ headers: { 'x-account': 'b' } }), mockResponse(), () => {
    passed += 1
  })
  assert.equal(passed, 2)
  limiter(mockRequest({ headers: { 'x-account': 'a' } }), mockResponse(), () =>
    assert.fail('same key must be limited'),
  )
})
