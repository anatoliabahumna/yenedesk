import { useEffect, useMemo, useState } from 'react'
import { ThemeContext } from './use-theme'

const STORAGE_KEY = 'theme'
const THEMES = new Set(['light', 'dark', 'system'])

function getInitialTheme() {
  if (typeof window === 'undefined') return 'system'

  const savedTheme = safeLocalStorageGet(STORAGE_KEY)
  if (THEMES.has(savedTheme)) return savedTheme

  return 'system'
}

function safeLocalStorageGet(key) {
  try {
    return window.localStorage.getItem(key)
  } catch {
    return null
  }
}

function safeLocalStorageSet(key, value) {
  try {
    window.localStorage.setItem(key, value)
  } catch {
    // Restricted browser contexts can block storage; theme still applies in memory.
  }
}

function getSystemThemeQuery() {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return null

  return window.matchMedia('(prefers-color-scheme: dark)')
}

function getSystemTheme() {
  return getSystemThemeQuery()?.matches ? 'dark' : 'light'
}

function resolveTheme(theme, systemTheme = getSystemTheme()) {
  if (theme === 'system') return systemTheme

  return theme === 'dark' ? 'dark' : 'light'
}

function applyTheme(theme, systemTheme) {
  if (typeof document === 'undefined') return

  const resolvedTheme = resolveTheme(theme, systemTheme)
  const root = document.documentElement
  root.classList.toggle('dark', resolvedTheme === 'dark')
  root.style.colorScheme = resolvedTheme
  root.dataset.theme = theme
}

export function ThemeProvider({ children }) {
  const [theme, setTheme] = useState(getInitialTheme)
  const [systemTheme, setSystemTheme] = useState(getSystemTheme)
  const resolvedTheme = resolveTheme(theme, systemTheme)

  useEffect(() => {
    applyTheme(theme, systemTheme)
    safeLocalStorageSet(STORAGE_KEY, theme)
  }, [systemTheme, theme])

  useEffect(() => {
    const mediaQuery = getSystemThemeQuery()
    if (!mediaQuery) return undefined

    const handleChange = (event) => {
      setSystemTheme(event.matches ? 'dark' : 'light')
    }

    if (typeof mediaQuery.addEventListener === 'function') {
      mediaQuery.addEventListener('change', handleChange)
      return () => mediaQuery.removeEventListener?.('change', handleChange)
    }

    if (typeof mediaQuery.addListener === 'function') {
      mediaQuery.addListener(handleChange)
      return () => mediaQuery.removeListener?.(handleChange)
    }

    return undefined
  }, [])

  const value = useMemo(
    () => ({
      resolvedTheme,
      theme,
      setTheme,
      toggleTheme: () => setTheme((currentTheme) => (resolveTheme(currentTheme, systemTheme) === 'dark' ? 'light' : 'dark')),
    }),
    [resolvedTheme, systemTheme, theme],
  )

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}
