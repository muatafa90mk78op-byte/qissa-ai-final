import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useApp } from '../context/AppContext.jsx'
import { api } from '../lib/api.js'
import { IconGoogle } from '../components/Icons.jsx'

export default function Login() {
  const { t, login, register, errorText, locale, setLocale } = useApp()
  const navigate = useNavigate()
  const [mode, setMode] = useState('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState(() =>
    new URLSearchParams(window.location.search).get('google') === 'failed' ? t('auth.googleFailed') : '',
  )
  const [busy, setBusy] = useState(false)
  const [googleReady, setGoogleReady] = useState(false)

  useEffect(() => {
    api
      .providers()
      .then((providers) => setGoogleReady(Boolean(providers?.google)))
      .catch(() => setGoogleReady(false))
  }, [])

  const submit = async (event) => {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      if (mode === 'signin') await login(email, password)
      else await register(email, password)
      navigate('/', { replace: true })
    } catch (err) {
      setError(errorText(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="auth-screen">
      <section className="auth-hero">
        <div className="auth-brand">
          <span className="brand-mark brand-mark-lg" aria-hidden="true">
            <span className="brand-mark-glyph" />
          </span>
          <span className="brand-text">
            <span className="brand-name">CLIPORA</span>
            <span className="brand-suffix">AI</span>
          </span>
        </div>
        <h1 className="auth-hero-title">{t('dash.heroTitle')}</h1>
        <p className="auth-hero-body">{t('dash.heroBody')}</p>
        <ul className="auth-points">
          <li>{t('dash.step1Title')}</li>
          <li>{t('dash.step2Title')}</li>
          <li>{t('dash.step3Title')}</li>
        </ul>
        <p className="auth-motto">{t('app.motto')}</p>
      </section>

      <section className="auth-panel">
        <div className="auth-panel-head">
          <h2>{mode === 'signin' ? t('auth.signIn') : t('auth.createAccount')}</h2>
          <div className="segmented segmented-sm" aria-label={t('common.language')}>
            <button type="button" className={locale === 'en' ? 'is-active' : ''} onClick={() => setLocale('en')}>
              EN
            </button>
            <button type="button" className={locale === 'ar' ? 'is-active' : ''} onClick={() => setLocale('ar')}>
              ع
            </button>
          </div>
        </div>

        <form onSubmit={submit} className="auth-form">
          <div className="field">
            <label htmlFor="email">{t('auth.email')}</label>
            <input
              id="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="password">{t('auth.password')}</label>
            <input
              id="password"
              type="password"
              autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            {mode === 'register' && <p className="field-hint">{t('auth.passwordHint')}</p>}
          </div>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
            {busy ? t('common.loading') : mode === 'signin' ? t('auth.signIn') : t('auth.createAccount')}
          </button>
        </form>

        <p className="auth-switch">
          {mode === 'signin' ? t('auth.noAccount') : t('auth.haveAccount')}{' '}
          <button
            type="button"
            className="link-button"
            onClick={() => {
              setMode(mode === 'signin' ? 'register' : 'signin')
              setError('')
            }}
          >
            {mode === 'signin' ? t('auth.createAccount') : t('auth.signIn')}
          </button>
        </p>

        <div className="auth-google">
          {googleReady ? (
            <a
              className="btn btn-ghost btn-block"
              href="/api/auth/google/start"
              target="_top"
              rel="noopener noreferrer"
            >
              <IconGoogle />
              {t('auth.googleSignIn')}
            </a>
          ) : (
            <button type="button" className="btn btn-ghost btn-block" disabled>
              <IconGoogle />
              {t('auth.googleSignIn')}
            </button>
          )}
          <p className="auth-note">{googleReady ? t('auth.googleHint') : t('auth.googleUnavailable')}</p>
        </div>

        <p className="auth-credit">{t('app.credit')}</p>
      </section>
    </div>
  )
}
