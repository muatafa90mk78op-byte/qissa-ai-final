import express from 'express'
import { query } from '../db.js'
import {
  clearSessionCookie,
  DUMMY_PASSWORD_HASH,
  hashPassword,
  publicUser,
  requireUser,
  setSessionCookie,
  signSession,
  verifyPassword,
} from '../auth.js'
import { clientAddress, rateLimit } from '../security.js'
import { googleConfigured } from '../google.js'

const router = express.Router()

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const LOCALES = new Set(['en', 'ar'])
const THEMES = new Set(['dark', 'light'])
const MIN_PASSWORD = 8
const MAX_PASSWORD = 1024

// Throttle credential endpoints so the API cannot be used to brute-force
// accounts. Registration is tighter (it also hashes a password and writes a row).
const registerLimiter = rateLimit({ name: 'register', windowMs: 60 * 60 * 1000, max: 10 })
const loginIpLimiter = rateLimit({ name: 'login-ip', windowMs: 15 * 60 * 1000, max: 30 })
const loginAccountLimiter = rateLimit({
  name: 'login-account',
  windowMs: 15 * 60 * 1000,
  max: 10,
  key: (req) => `${clientAddress(req)}:${String(req.body?.email || '').trim().toLowerCase()}`,
})

function passwordProblem(password) {
  return password.length < MIN_PASSWORD || password.length > MAX_PASSWORD
}

// Public capability probe so the sign-in screen knows whether the Google button
// can start a real OAuth flow.
router.get('/providers', (_req, res) => {
  res.json({ google: googleConfigured() })
})

router.post('/register', registerLimiter, async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase()
  const password = String(req.body?.password || '')
  const locale = LOCALES.has(req.body?.locale) ? req.body.locale : 'en'
  const theme = THEMES.has(req.body?.theme) ? req.body.theme : 'dark'

  if (email.length > 254 || !EMAIL_RE.test(email)) return res.status(400).json({ error: 'INVALID_EMAIL' })
  if (passwordProblem(password)) return res.status(400).json({ error: 'WEAK_PASSWORD' })

  const exists = await query('select 1 from users where email = $1', [email])
  if (exists.rows.length) return res.status(409).json({ error: 'EMAIL_IN_USE' })

  const { rows } = await query(
    `insert into users (email, password_hash, locale, theme) values ($1, $2, $3, $4) returning *`,
    [email, await hashPassword(password), locale, theme],
  )
  const user = rows[0]
  setSessionCookie(res, signSession(user), req)
  res.status(201).json({ user: publicUser(user) })
})

router.post('/login', loginIpLimiter, loginAccountLimiter, async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase()
  const password = String(req.body?.password || '').slice(0, MAX_PASSWORD)
  const { rows } = await query('select * from users where email = $1', [email])
  const user = rows[0]

  // Always run one bcrypt comparison so response time does not reveal whether
  // the email exists.
  const matches = await verifyPassword(password, user?.password_hash || DUMMY_PASSWORD_HASH)
  if (!user || !matches) {
    await query('insert into audit_events (user_id, action, detail) values ($1, $2, $3)', [
      user?.id || null,
      'auth.login_failed',
      JSON.stringify({ ip: clientAddress(req) }),
    ]).catch(() => {})
    return res.status(401).json({ error: 'INVALID_CREDENTIALS' })
  }

  setSessionCookie(res, signSession(user), req)
  res.json({ user: publicUser(user) })
})

router.post('/logout', (req, res) => {
  clearSessionCookie(res, req)
  res.json({ ok: true })
})

router.get('/me', requireUser, (req, res) => {
  res.json({ user: publicUser(req.user) })
})

router.delete('/account', requireUser, async (req, res) => {
  const confirm = String(req.body?.confirmEmail || '').trim().toLowerCase()
  if (confirm !== req.user.email) return res.status(400).json({ error: 'CONFIRMATION_MISMATCH' })
  await query('insert into audit_events (user_id, action, detail) values ($1, $2, $3)', [
    req.user.id,
    'account.deleted',
    JSON.stringify({ email: req.user.email }),
  ])
  await query('delete from users where id = $1', [req.user.id])
  clearSessionCookie(res, req)
  res.json({ ok: true })
})

export default router
