import crypto from 'node:crypto'
import express from 'express'
import { query } from '../db.js'
import { setSessionCookie, signSession } from '../auth.js'
import { isHttps } from '../security.js'
import {
  buildAuthorizationUrl,
  exchangeCodeForProfile,
  googleConfigured,
  googleRedirectUri,
} from '../google.js'

const router = express.Router()

const STATE_COOKIE = 'clipora_oauth_state'
const STATE_PATH = '/api/auth/google'
const STATE_TTL_MS = 10 * 60 * 1000

function fail(res) {
  return res.redirect(303, '/login?google=failed')
}

/** Find the account for a Google profile, linking or creating it as needed. */
async function upsertGoogleUser(profile) {
  const existing = await query(
    'select * from users where google_sub = $1 or email = $2 limit 1',
    [profile.sub, profile.email],
  )
  const user = existing.rows[0]
  if (user) {
    if (user.google_sub === profile.sub) return user
    // Google verified this email, so an existing password account with the same
    // address is linked to the Google identity.
    const { rows } = await query(
      `update users set google_sub = $2, avatar_url = coalesce($3, avatar_url), updated_at = now()
       where id = $1 returning *`,
      [user.id, profile.sub, profile.picture],
    )
    return rows[0]
  }

  const { rows } = await query(
    `insert into users (email, password_hash, google_sub, avatar_url)
     values ($1, null, $2, $3) returning *`,
    [profile.email, profile.sub, profile.picture],
  )
  await query('insert into audit_events (user_id, action, detail) values ($1, $2, $3)', [
    rows[0].id,
    'account.created',
    JSON.stringify({ provider: 'google' }),
  ])
  return rows[0]
}

router.get('/start', (req, res) => {
  if (!googleConfigured()) return res.redirect(303, '/login?google=unconfigured')

  const state = crypto.randomBytes(24).toString('hex')
  res.cookie(STATE_COOKIE, state, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isHttps(req),
    path: STATE_PATH,
    maxAge: STATE_TTL_MS,
  })
  res.redirect(303, buildAuthorizationUrl({ redirectUri: googleRedirectUri(req), state }))
})

router.get('/callback', async (req, res) => {
  const { code, state, error } = req.query
  const expected = req.cookies?.[STATE_COOKIE]
  res.clearCookie(STATE_COOKIE, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isHttps(req),
    path: STATE_PATH,
  })

  if (error || !code || !state || !expected) return fail(res)

  const received = Buffer.from(String(state))
  const stored = Buffer.from(String(expected))
  if (received.length !== stored.length || !crypto.timingSafeEqual(received, stored)) {
    return fail(res)
  }

  try {
    const profile = await exchangeCodeForProfile({
      code: String(code),
      redirectUri: googleRedirectUri(req),
    })
    const user = await upsertGoogleUser(profile)
    setSessionCookie(res, signSession(user), req)
    res.redirect(303, '/')
  } catch (err) {
    console.error('[auth] google sign-in failed:', err?.message || err)
    fail(res)
  }
})

export default router
