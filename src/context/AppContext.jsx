import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { api, ApiError } from '../lib/api.js'
import { dictionaries } from '../i18n/dictionaries.js'

const AppContext = createContext(null)

const STORAGE_LOCALE = 'clipora.locale'
const STORAGE_THEME = 'clipora.theme'

function initialLocale(user) {
  const stored = localStorage.getItem(STORAGE_LOCALE)
  if (stored === 'en' || stored === 'ar') return stored
  if (user?.locale === 'en' || user?.locale === 'ar') return user.locale
  return navigator.language?.toLowerCase().startsWith('ar') ? 'ar' : 'en'
}

function initialTheme(user) {
  const stored = localStorage.getItem(STORAGE_THEME)
  if (stored === 'dark' || stored === 'light') return stored
  return user?.theme === 'light' ? 'light' : 'dark'
}

export function AppProvider({ children }) {
  const [user, setUser] = useState(null)
  const [status, setStatus] = useState('loading')
  const [locale, setLocaleState] = useState(() => initialLocale(null))
  const [theme, setThemeState] = useState(() => initialTheme(null))

  useEffect(() => {
    let cancelled = false
    api
      .me()
      .then(({ user: me }) => {
        if (cancelled) return
        setUser(me)
        setStatus('authed')
        setLocaleState(initialLocale(me))
        setThemeState(initialTheme(me))
      })
      .catch(() => {
        if (!cancelled) setStatus('anonymous')
      })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    const root = document.documentElement
    root.lang = locale
    root.dir = locale === 'ar' ? 'rtl' : 'ltr'
    localStorage.setItem(STORAGE_LOCALE, locale)
  }, [locale])

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    localStorage.setItem(STORAGE_THEME, theme)
  }, [theme])

  const persist = useCallback(
    (next) => {
      if (status !== 'authed') return
      api.updateSettings(next).catch(() => {})
    },
    [status],
  )

  const setLocale = useCallback(
    (next) => {
      setLocaleState(next)
      persist({ locale: next, theme })
    },
    [persist, theme],
  )

  const setTheme = useCallback(
    (next) => {
      setThemeState(next)
      persist({ locale, theme: next })
    },
    [locale, persist],
  )

  const login = useCallback(async (email, password) => {
    const { user: me } = await api.login({ email, password, locale, theme })
    setUser(me)
    setStatus('authed')
    return me
  }, [locale, theme])

  const register = useCallback(
    async (email, password) => {
      const { user: me } = await api.register({ email, password, locale, theme })
      setUser(me)
      setStatus('authed')
      return me
    },
    [locale, theme],
  )

  const logout = useCallback(async () => {
    await api.logout().catch(() => {})
    setUser(null)
    setStatus('anonymous')
  }, [])

  const t = useCallback(
    (key, vars) => {
      const dict = dictionaries[locale] || dictionaries.en
      let value = dict[key] ?? dictionaries.en[key] ?? key
      if (vars) {
        for (const [name, replacement] of Object.entries(vars)) {
          value = value.replaceAll(`{${name}}`, String(replacement))
        }
      }
      return value
    },
    [locale],
  )

  const errorText = useCallback(
    (err) => {
      if (err instanceof ApiError) {
        const key = `err.${err.code}`
        const dict = dictionaries[locale] || dictionaries.en
        if (dict[key] || dictionaries.en[key]) return t(key)
        return err.code || t('err.INTERNAL_ERROR')
      }
      return t('err.NETWORK')
    },
    [locale, t],
  )

  const value = useMemo(
    () => ({
      user,
      status,
      locale,
      theme,
      setLocale,
      setTheme,
      login,
      register,
      logout,
      t,
      errorText,
      setUser,
    }),
    [user, status, locale, theme, setLocale, setTheme, login, register, logout, t, errorText],
  )

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>
}

export function useApp() {
  const ctx = useContext(AppContext)
  if (!ctx) throw new Error('useApp must be used inside AppProvider')
  return ctx
}

export function useT() {
  return useApp().t
}
