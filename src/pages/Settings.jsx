import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../lib/api.js'
import { useApp } from '../context/AppContext.jsx'
import { IconDatabase, IconGlobe, IconMoon, IconShield, IconSun } from '../components/Icons.jsx'
import { formatBytes, formatDate } from '../lib/format.js'

export default function Settings() {
  const { t, user, locale, theme, setLocale, setTheme, logout, errorText } = useApp()
  const navigate = useNavigate()
  const [usage, setUsage] = useState(null)
  const [confirmEmail, setConfirmEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    api
      .usage()
      .then(setUsage)
      .catch(() => setUsage(null))
  }, [])

  const deleteAccount = async (event) => {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      await api.deleteAccount({ confirmEmail })
      await logout()
      navigate('/login', { replace: true })
    } catch (err) {
      setError(errorText(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="page-stack">
      <header className="page-head">
        <div>
          <h1>{t('set.title')}</h1>
          <p className="page-sub">{t('set.subtitle')}</p>
        </div>
      </header>

      <div className="settings-grid">
        <section className="panel">
          <div className="panel-head">
            <h2>{t('set.profile')}</h2>
          </div>
          <p className="muted-note">{t('set.profileBody')}</p>
          <dl className="detail-list">
            <div>
              <dt>{t('set.email')}</dt>
              <dd>{user?.email}</dd>
            </div>
            <div>
              <dt>{t('set.memberSince')}</dt>
              <dd>{formatDate(user?.createdAt, locale)}</dd>
            </div>
          </dl>
        </section>

        <section className="panel">
          <div className="panel-head">
            <h2>{t('set.google')}</h2>
            <span className="verify-pill no">{t('set.googleUnavailable')}</span>
          </div>
          <p className="muted-note">{t('set.googleBody')}</p>
        </section>

        <section className="panel">
          <div className="panel-head">
            <h2>
              <IconGlobe width={18} height={18} /> {t('set.language')}
            </h2>
          </div>
          <p className="muted-note">{t('set.languageBody')}</p>
          <div className="segmented">
            <button type="button" className={locale === 'en' ? 'is-active' : ''} onClick={() => setLocale('en')}>
              English
            </button>
            <button type="button" className={locale === 'ar' ? 'is-active' : ''} onClick={() => setLocale('ar')}>
              العربية
            </button>
          </div>
        </section>

        <section className="panel">
          <div className="panel-head">
            <h2>
              {theme === 'dark' ? <IconMoon width={18} height={18} /> : <IconSun width={18} height={18} />}{' '}
              {t('set.theme')}
            </h2>
          </div>
          <p className="muted-note">{t('set.themeBody')}</p>
          <div className="segmented">
            <button type="button" className={theme === 'dark' ? 'is-active' : ''} onClick={() => setTheme('dark')}>
              <IconMoon width={16} height={16} /> {t('common.dark')}
            </button>
            <button type="button" className={theme === 'light' ? 'is-active' : ''} onClick={() => setTheme('light')}>
              <IconSun width={16} height={16} /> {t('common.light')}
            </button>
          </div>
        </section>

        <section className="panel">
          <div className="panel-head">
            <h2>
              <IconDatabase width={18} height={18} /> {t('set.storage')}
            </h2>
          </div>
          <p className="muted-note">{t('set.storageBody')}</p>
          <dl className="detail-list">
            <div>
              <dt>{t('set.storageProjects')}</dt>
              <dd>{usage?.projects ?? '—'}</dd>
            </div>
            <div>
              <dt>{t('set.storageUsed')}</dt>
              <dd>{usage ? formatBytes(usage.storageBytes) : '—'}</dd>
            </div>
          </dl>
        </section>

        <section className="panel">
          <div className="panel-head">
            <h2>
              <IconShield width={18} height={18} /> {t('set.retention')}
            </h2>
          </div>
          <p className="muted-note">{t('set.retentionBody')}</p>
        </section>

        <section className="panel">
          <div className="panel-head">
            <h2>{t('set.privacy')}</h2>
          </div>
          <p className="muted-note">{t('set.privacyBody')}</p>
        </section>

        <section className="panel">
          <div className="panel-head">
            <h2>{t('set.support')}</h2>
          </div>
          <p className="muted-note">{t('set.supportBody')}</p>
        </section>

        <section className="panel">
          <div className="panel-head">
            <h2>{t('set.subscription')}</h2>
            <span className="verify-pill no">{t('set.googleUnavailable')}</span>
          </div>
          <p className="muted-note">{t('set.subscriptionBody')}</p>
        </section>

        <section className="panel panel-danger">
          <div className="panel-head">
            <h2>{t('set.account')}</h2>
          </div>
          <p className="muted-note">{t('set.deleteAccountBody')}</p>
          <form className="delete-form" onSubmit={deleteAccount}>
            <div className="field">
              <label htmlFor="confirmEmail">{t('set.deleteConfirmLabel')}</label>
              <input
                id="confirmEmail"
                type="email"
                dir="ltr"
                value={confirmEmail}
                onChange={(e) => setConfirmEmail(e.target.value)}
                required
              />
            </div>
            {error && <p className="form-error">{error}</p>}
            <button type="submit" className="btn btn-danger" disabled={busy || confirmEmail !== user?.email}>
              {t('set.deleteAccount')}
            </button>
          </form>
        </section>
      </div>
    </div>
  )
}
