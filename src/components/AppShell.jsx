import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useApp } from '../context/AppContext.jsx'
import {
  IconClose,
  IconFolder,
  IconGrid,
  IconMenu,
  IconMoon,
  IconPlus,
  IconSettings,
  IconSun,
} from './Icons.jsx'

const NAV = [
  { to: '/', key: 'nav.dashboard', icon: IconGrid, end: true },
  { to: '/create', key: 'nav.create', icon: IconPlus },
  { to: '/projects', key: 'nav.projects', icon: IconFolder },
  { to: '/settings', key: 'nav.settings', icon: IconSettings },
]

export default function AppShell() {
  const { t, locale, setLocale, theme, setTheme, user, logout } = useApp()
  const [open, setOpen] = useState(false)
  const location = useLocation()
  const navigate = useNavigate()

  useEffect(() => {
    setOpen(false)
  }, [location.pathname])

  useEffect(() => {
    document.body.classList.toggle('nav-locked', open)
    return () => document.body.classList.remove('nav-locked')
  }, [open])

  return (
    <div className="shell">
      <div
        className={`shell-scrim ${open ? 'is-open' : ''}`}
        onClick={() => setOpen(false)}
        aria-hidden="true"
      />
      <aside className={`sidebar ${open ? 'is-open' : ''}`} aria-label={t('nav.openMenu')}>
        <div className="sidebar-head">
          <NavLink to="/" className="brand" onClick={() => setOpen(false)}>
            <span className="brand-mark" aria-hidden="true">
              <span className="brand-mark-glyph" />
            </span>
            <span className="brand-text">
              <span className="brand-name">CLIPORA</span>
              <span className="brand-suffix">AI</span>
            </span>
          </NavLink>
          <button
            type="button"
            className="icon-button sidebar-close"
            onClick={() => setOpen(false)}
            aria-label={t('nav.closeMenu')}
          >
            <IconClose />
          </button>
        </div>

        <nav className="nav">
          {NAV.map(({ to, key, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) => `nav-item ${isActive ? 'is-active' : ''}`}
            >
              <Icon />
              <span>{t(key)}</span>
            </NavLink>
          ))}
        </nav>

        <div className="sidebar-foot">
          <div className="pref-group">
            <span className="pref-label">{t('common.language')}</span>
            <div className="segmented segmented-sm">
              <button
                type="button"
                className={locale === 'en' ? 'is-active' : ''}
                onClick={() => setLocale('en')}
              >
                EN
              </button>
              <button
                type="button"
                className={locale === 'ar' ? 'is-active' : ''}
                onClick={() => setLocale('ar')}
              >
                ع
              </button>
            </div>
          </div>
          <div className="pref-group">
            <span className="pref-label">{t('common.theme')}</span>
            <div className="segmented segmented-sm">
              <button
                type="button"
                className={theme === 'dark' ? 'is-active' : ''}
                onClick={() => setTheme('dark')}
                aria-label={t('common.dark')}
                title={t('common.dark')}
              >
                <IconMoon />
              </button>
              <button
                type="button"
                className={theme === 'light' ? 'is-active' : ''}
                onClick={() => setTheme('light')}
                aria-label={t('common.light')}
                title={t('common.light')}
              >
                <IconSun />
              </button>
            </div>
          </div>
          <div className="account-chip">
            <span className="account-avatar" aria-hidden="true">
              {user?.email?.[0]?.toUpperCase() || '?'}
            </span>
            <span className="account-email" title={user?.email}>
              {user?.email}
            </span>
          </div>
          <button type="button" className="text-button" onClick={logout}>
            {t('common.logout')}
          </button>
        </div>
      </aside>

      <div className="shell-main">
        <header className="topbar">
          <button
            type="button"
            className="icon-button topbar-menu"
            onClick={() => setOpen(true)}
            aria-label={t('nav.openMenu')}
          >
            <IconMenu />
          </button>
          <NavLink to="/" className="topbar-brand">
            CLIPORA <span>AI</span>
          </NavLink>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => navigate('/create')}>
            <IconPlus width={16} height={16} />
            <span>{t('dash.newProject')}</span>
          </button>
        </header>
        <main className="page">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
