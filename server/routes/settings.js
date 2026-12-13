import express from 'express'
import { query } from '../db.js'
import { publicUser, requireUser } from '../auth.js'

const router = express.Router()
const LOCALES = new Set(['en', 'ar'])
const THEMES = new Set(['dark', 'light'])

router.put('/', requireUser, async (req, res) => {
  const locale = LOCALES.has(req.body?.locale) ? req.body.locale : req.user.locale
  const theme = THEMES.has(req.body?.theme) ? req.body.theme : req.user.theme
  const { rows } = await query(
    'update users set locale = $2, theme = $3, updated_at = now() where id = $1 returning *',
    [req.user.id, locale, theme],
  )
  res.json({ user: publicUser(rows[0]) })
})

export default router
