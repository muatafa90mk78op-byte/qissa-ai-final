import crypto from 'node:crypto'
import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import { query } from './db.js'
import { isHttps } from './security.js'

const COOKIE = 'clipora_session'
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000
// Pin the signing algorithm so a forged token can never downgrade to "none"
// or trick the verifier into treating the public key material as an HMAC key.
const JWT_ALG = 'HS256'

// Compared against when no account matches, so a failed login costs the same
// time whether or not the email exists (no account enumeration by timing).
export const DUMMY_PASSWORD_HASH = bcrypt.hashSync(crypto.randomUUID(), 10)

let warnedAboutSecret = false

function secret() {
  const value = process.env.JWT_SECRET
  if (!value) throw new Error('JWT_SECRET is not configured')
  if (!warnedAboutSecret && value.length < 32) {
    warnedAboutSecret = true
    console.warn('[auth] JWT_SECRET is shorter than 32 characters; use a longer random key.')
  }
  return value
}

export function signSession(user) {
  return jwt.sign({ sub: user.id, email: user.email }, secret(), {
    algorithm: JWT_ALG,
    expiresIn: '30d',
  })
}

function secureCookie(req) {
  return process.env.COOKIE_SECURE === '1' || isHttps(req)
}

export function setSessionCookie(res, token, req) {
  res.cookie(COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: secureCookie(req),
    path: '/',
    maxAge: MAX_AGE_MS,
  })
}

export function clearSessionCookie(res, req) {
  res.clearCookie(COOKIE, {
    httpOnly: true,
    sameSite: 'lax',
    secure: secureCookie(req),
    path: '/',
  })
}

export function readSession(req) {
  const token = req.cookies?.[COOKIE]
  if (!token) return null
  try {
    return jwt.verify(token, secret(), { algorithms: [JWT_ALG] })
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
  try {
    const { rows } = await query('select * from users where id = $1', [session.sub])
    if (!rows[0]) return res.status(401).json({ error: 'UNAUTHORIZED' })
    req.user = rows[0]
    next()
  } catch (err) {
    next(err)
  }
}
