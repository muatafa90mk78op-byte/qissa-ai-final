import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import { query } from './db.js'

const COOKIE = 'clipora_session'
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000

function secret() {
  const value = process.env.JWT_SECRET
  if (!value) throw new Error('JWT_SECRET is not configured')
  return value
}

export function signSession(user) {
  return jwt.sign({ sub: user.id, email: user.email }, secret(), { expiresIn: '30d' })
}

export function setSessionCookie(res, token) {
  res.cookie(COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.COOKIE_SECURE === '1',
    path: '/',
    maxAge: MAX_AGE_MS,
  })
}

export function clearSessionCookie(res) {
  res.clearCookie(COOKIE, { path: '/' })
}

export function readSession(req) {
  const token = req.cookies?.[COOKIE]
  if (!token) return null
  try {
    return jwt.verify(token, secret())
  } catch {
    return null
  }
}

export async function hashPassword(password) {
  return bcrypt.hash(password, 10)
}

export async function verifyPassword(password, hash) {
  return bcrypt.compare(password, hash)
}

export function publicUser(row) {
  return {
    id: row.id,
    email: row.email,
    locale: row.locale,
    theme: row.theme,
    createdAt: row.created_at,
  }
}

export async function requireUser(req, res, next) {
  const session = readSession(req)
  if (!session?.sub) return res.status(401).json({ error: 'UNAUTHORIZED' })
  const { rows } = await query('select * from users where id = $1', [session.sub])
  if (!rows[0]) return res.status(401).json({ error: 'UNAUTHORIZED' })
  req.user = rows[0]
  next()
}
