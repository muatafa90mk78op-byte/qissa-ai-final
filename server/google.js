// Google sign-in helpers: the OAuth 2.0 authorization-code flow with the
// "openid email profile" scopes. The account chooser is requested explicitly
// (prompt=select_account) so the user always picks which saved Google account
// to sign in with.

import { forwardedProto } from './security.js'

const AUTH_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth'
const TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token'
const TOKENINFO_ENDPOINT = 'https://oauth2.googleapis.com/tokeninfo'
const ISSUERS = new Set(['accounts.google.com', 'https://accounts.google.com'])

export function googleConfigured() {
  return Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET)
}

/**
 * The callback URL registered in the Google Cloud console. GOOGLE_REDIRECT_URI
 * wins; otherwise it is derived from the request's public scheme and host.
 */
export function googleRedirectUri(req) {
  if (process.env.GOOGLE_REDIRECT_URI) return process.env.GOOGLE_REDIRECT_URI
  const proto = forwardedProto(req) || (req.secure ? 'https' : 'http')
  const host = String(req.get('x-forwarded-host') || req.get('host') || '')
    .split(',')[0]
    .trim()
  return `${proto}://${host}/api/auth/google/callback`
}

export function buildAuthorizationUrl({ redirectUri, state }) {
  const params = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'openid email profile',
    state,
    prompt: 'select_account',
    access_type: 'online',
  })
  return `${AUTH_ENDPOINT}?${params.toString()}`
}

/**
 * Exchange the one-time code for tokens, then validate the returned ID token.
 * The token arrives from Google's token endpoint over TLS; it is still checked
 * against Google's tokeninfo endpoint for audience, issuer, expiry and a
 * verified email.
 */
export async function exchangeCodeForProfile({ code, redirectUri }) {
  const res = await fetch(TOKEN_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: process.env.GOOGLE_CLIENT_ID,
      client_secret: process.env.GOOGLE_CLIENT_SECRET,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
    }),
    signal: AbortSignal.timeout(15000),
  })
  if (!res.ok) throw new Error('GOOGLE_TOKEN_EXCHANGE_FAILED')
  const tokens = await res.json().catch(() => ({}))
  if (!tokens.id_token) throw new Error('GOOGLE_NO_ID_TOKEN')
  return verifyIdToken(tokens.id_token)
}

export async function verifyIdToken(idToken) {
  const res = await fetch(`${TOKENINFO_ENDPOINT}?id_token=${encodeURIComponent(idToken)}`, {
    signal: AbortSignal.timeout(10000),
  })
  if (!res.ok) throw new Error('GOOGLE_INVALID_ID_TOKEN')
  const claims = await res.json().catch(() => ({}))

  const now = Math.floor(Date.now() / 1000)
  if (claims.aud !== process.env.GOOGLE_CLIENT_ID) throw new Error('GOOGLE_AUDIENCE_MISMATCH')
  if (!ISSUERS.has(String(claims.iss))) throw new Error('GOOGLE_ISSUER_MISMATCH')
  if (!claims.exp || Number(claims.exp) < now) throw new Error('GOOGLE_TOKEN_EXPIRED')
  if (String(claims.email_verified) !== 'true') throw new Error('GOOGLE_EMAIL_UNVERIFIED')
  if (!claims.email || !claims.sub) throw new Error('GOOGLE_PROFILE_INCOMPLETE')

  return {
    sub: String(claims.sub),
    email: String(claims.email).trim().toLowerCase(),
    name: typeof claims.name === 'string' ? claims.name : null,
    picture: typeof claims.picture === 'string' ? claims.picture : null,
  }
}
