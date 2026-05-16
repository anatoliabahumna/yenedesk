import { useEffect, useMemo, useState } from 'react'
import { ThemeContext } from './use-theme'

const STORAGE_KEY = 'theme'
const DENSITY_STORAGE_KEY = 'density'
const THEMES = new Set(['light', 'dark', 'system'])
const DENSITIES = new Set(['compact', 'cozy', 'comfortable'])

function getInitialTheme() {
  if (typeof window === 'undefined') return 'system'

  const savedTheme = window.localStorage.getItem(STORAGE_KEY)
  if (THEMES.has(savedTheme)) return savedTheme

  return 'system'
}

function getInitialDensity() {
  if (typeof window === 'undefined') return 'cozy'

  const savedDensity = window.localStorage.getItem(DENSITY_STORAGE_KEY)
  if (DENSITIES.has(savedDensity)) return savedDensity

  return 'cozy'
}

function resolveTheme(theme) {
  if (theme === 'system' && typeof window !== 'undefined') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  }

  return theme === 'dark' ? 'dark' : 'light'
}

export function applyDensity(density) {
  if (typeof document === 'undefined') return

  document.body.dataset.density = DENSITIES.has(density) ? density : 'cozy'
}

function applyTheme(theme) {
  if (typeof document === 'undefined') return

  const resolvedTheme = resolveTheme(theme)
  const root = document.documentElement
  root.classList.toggle('dark', resolvedTheme === 'dark')
  root.style.colorScheme = resolvedTheme
  root.dataset.theme = theme
}

export function ThemeProvider({ children }) {
  const [theme, setTheme] = useState(getInitialTheme)
  const [density, setDensity] = useState(getInitialDensity)
  const resolvedTheme = resolveTheme(theme)

  useEffect(() => {
    applyTheme(theme)
    window.localStorage.setItem(STORAGE_KEY, theme)
  }, [theme])

  useEffect(() => {
    applyDensity(density)
    window.localStorage.setItem(DENSITY_STORAGE_KEY, density)
  }, [density])

  useEffect(() => {
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)')

    const handleChange = () => {
      if (theme !== 'system') return
      applyTheme('system')
    }

    mediaQuery.addEventListener('change', handleChange)
    return () => mediaQuery.removeEventListener('change', handleChange)
  }, [theme])

  const value = useMemo(
    () => ({
      density,
      resolvedTheme,
      setDensity,
      theme,
      setTheme,
      toggleTheme: () => setTheme((currentTheme) => (resolveTheme(currentTheme) === 'dark' ? 'light' : 'dark')),
    }),
    [density, resolvedTheme, theme],
  )

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}
