import express from 'express'
import { query } from '../db.js'
import {
  clearSessionCookie,
  hashPassword,
  publicUser,
  requireUser,
  setSessionCookie,
  signSession,
  verifyPassword,
} from '../auth.js'

const router = express.Router()

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const LOCALES = new Set(['en', 'ar'])
const THEMES = new Set(['dark', 'light'])

router.post('/register', async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase()
  const password = String(req.body?.password || '')
  const locale = LOCALES.has(req.body?.locale) ? req.body.locale : 'en'
  const theme = THEMES.has(req.body?.theme) ? req.body.theme : 'dark'

  if (!EMAIL_RE.test(email)) return res.status(400).json({ error: 'INVALID_EMAIL' })
  if (password.length < 8) return res.status(400).json({ error: 'WEAK_PASSWORD' })

  const exists = await query('select 1 from users where email = $1', [email])
  if (exists.rows.length) return res.status(409).json({ error: 'EMAIL_IN_USE' })

  const { rows } = await query(
    `insert into users (email, password_hash, locale, theme) values ($1, $2, $3, $4) returning *`,
    [email, await hashPassword(password), locale, theme],
  )
  const user = rows[0]
  setSessionCookie(res, signSession(user))
  res.status(201).json({ user: publicUser(user) })
})

router.post('/login', async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase()
  const password = String(req.body?.password || '')
  const { rows } = await query('select * from users where email = $1', [email])
  const user = rows[0]
  if (!user || !(await verifyPassword(password, user.password_hash))) {
    return res.status(401).json({ error: 'INVALID_CREDENTIALS' })
  }
  setSessionCookie(res, signSession(user))
  res.json({ user: publicUser(user) })
})

router.post('/logout', (req, res) => {
  clearSessionCookie(res)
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
  clearSessionCookie(res)
  res.json({ ok: true })
})

export default router
