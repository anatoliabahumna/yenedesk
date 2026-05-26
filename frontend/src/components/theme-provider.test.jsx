import { act, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { ThemeProvider } from './theme-provider'
import { renderWithProviders } from '@/test/test-utils'
import { useTheme } from './use-theme'

function ThemeConsumer() {
  const { resolvedTheme } = useTheme()
  return <p>Resolved theme: {resolvedTheme}</p>
}

describe('ThemeProvider', () => {
  it('renders when localStorage access is blocked', () => {
    const localStorageDescriptor = Object.getOwnPropertyDescriptor(window, 'localStorage')
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      value: {
        getItem: vi.fn(() => {
          throw new Error('Blocked')
        }),
        setItem: vi.fn(() => {
          throw new Error('Blocked')
        }),
      },
    })

    try {
      renderWithProviders(
        <ThemeProvider>
          <p>Theme content</p>
        </ThemeProvider>,
      )

      expect(screen.getByText('Theme content')).toBeInTheDocument()
      expect(document.documentElement.dataset.theme).toBe('system')
    } finally {
      Object.defineProperty(window, 'localStorage', localStorageDescriptor)
    }
  })

  it('uses legacy media query listeners when modern listeners are unavailable', () => {
    const addListener = vi.fn()
    const removeListener = vi.fn()
    const originalMatchMedia = window.matchMedia
    window.matchMedia = vi.fn().mockImplementation((query) => ({
      matches: false,
      media: query,
      addListener,
      removeListener,
    }))

    try {
      const { unmount } = renderWithProviders(
        <ThemeProvider>
          <p>Theme content</p>
        </ThemeProvider>,
      )

      expect(addListener).toHaveBeenCalledWith(expect.any(Function))
      unmount()
      expect(removeListener).toHaveBeenCalledWith(expect.any(Function))
    } finally {
      window.matchMedia = originalMatchMedia
    }
  })

  it('updates context consumers when the system theme changes', () => {
    let changeHandler
    const originalMatchMedia = window.matchMedia
    const mediaQuery = {
      matches: false,
      media: '(prefers-color-scheme: dark)',
      addEventListener: vi.fn((eventName, handler) => {
        if (eventName === 'change') changeHandler = handler
      }),
      removeEventListener: vi.fn(),
    }
    window.matchMedia = vi.fn(() => mediaQuery)

    try {
      renderWithProviders(
        <ThemeProvider>
          <ThemeConsumer />
        </ThemeProvider>,
      )

      expect(screen.getByText('Resolved theme: light')).toBeInTheDocument()

      act(() => {
        changeHandler({ matches: true })
      })

      expect(screen.getByText('Resolved theme: dark')).toBeInTheDocument()
      expect(document.documentElement).toHaveClass('dark')
    } finally {
      window.matchMedia = originalMatchMedia
    }
  })
})
