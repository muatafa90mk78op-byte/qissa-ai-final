import test from 'node:test'
import assert from 'node:assert/strict'
import { buildAuthorizationUrl, googleConfigured, googleRedirectUri } from '../server/google.js'

process.env.GOOGLE_CLIENT_ID = 'test-client-id'

function mockRequest({ proto = 'http', host = 'localhost:3000', forwardedHost } = {}) {
  const headers = { 'x-forwarded-proto': proto, host }
  if (forwardedHost) headers['x-forwarded-host'] = forwardedHost
  return {
    secure: proto === 'https',
    headers,
    get(name) {
      return headers[String(name).toLowerCase()]
    },
  }
}

test('google sign-in reports unconfigured without a client secret', () => {
  delete process.env.GOOGLE_CLIENT_SECRET
  assert.equal(googleConfigured(), false)
  process.env.GOOGLE_CLIENT_SECRET = 'test-secret'
  assert.equal(googleConfigured(), true)
})

test('authorization URL asks Google for the account chooser', () => {
  const url = new URL(
    buildAuthorizationUrl({ redirectUri: 'https://app.example/api/auth/google/callback', state: 'abc123' }),
  )
  assert.equal(url.origin + url.pathname, 'https://accounts.google.com/o/oauth2/v2/auth')
  assert.equal(url.searchParams.get('client_id'), 'test-client-id')
  assert.equal(url.searchParams.get('redirect_uri'), 'https://app.example/api/auth/google/callback')
  assert.equal(url.searchParams.get('response_type'), 'code')
  assert.equal(url.searchParams.get('scope'), 'openid email profile')
  assert.equal(url.searchParams.get('state'), 'abc123')
  assert.equal(url.searchParams.get('prompt'), 'select_account')
})

test('redirect URI is derived from the public scheme and host', () => {
  const req = mockRequest({ proto: 'https', host: 'localhost:3000', forwardedHost: '3000-preview.example' })
  assert.equal(googleRedirectUri(req), 'https://3000-preview.example/api/auth/google/callback')
})

test('an explicit redirect URI overrides the derived one', () => {
  process.env.GOOGLE_REDIRECT_URI = 'https://clipora.example/api/auth/google/callback'
  try {
    assert.equal(
      googleRedirectUri(mockRequest()),
      'https://clipora.example/api/auth/google/callback',
    )
  } finally {
    delete process.env.GOOGLE_REDIRECT_URI
  }
})
