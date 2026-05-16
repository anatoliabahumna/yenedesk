import { render } from '@testing-library/react'
import { vi } from 'vitest'
import { ThemeContext } from '@/components/use-theme'
import { ToastContext } from '@/components/ui/use-toast'

export function createToastMock() {
  return {
    success: vi.fn(),
    error: vi.fn(),
    warning: vi.fn(),
    info: vi.fn(),
  }
}

export function renderWithProviders(ui, { toast = createToastMock(), theme = 'light', density = 'cozy' } = {}) {
  const themeValue = {
    density,
    resolvedTheme: theme === 'dark' ? 'dark' : 'light',
    setDensity: vi.fn(),
    theme,
    setTheme: vi.fn(),
    toggleTheme: vi.fn(),
  }

  const Wrapper = ({ children }) => (
    <ThemeContext.Provider value={themeValue}>
      <ToastContext.Provider value={{ toast, removeToast: vi.fn() }}>
        {children}
      </ToastContext.Provider>
    </ThemeContext.Provider>
  )

  return {
    ...render(ui, { wrapper: Wrapper }),
    themeValue,
    toast,
  }
}
