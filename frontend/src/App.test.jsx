import { screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '@/test/test-utils'

vi.mock('./components/AuthProvider', () => ({
  AuthProvider: ({ children }) => children,
  useAuth: () => ({
    status: 'authenticated',
    isAuthenticated: true,
  }),
}))

vi.mock('./components/Layout', async () => {
  const { Outlet } = await vi.importActual('react-router-dom')

  return {
    default: function LayoutMock() {
      return (
        <div data-testid="layout">
          <Outlet />
        </div>
      )
    },
  }
})

vi.mock('./pages/Home', () => ({
  default: () => <div data-testid="home-page">Today page</div>,
}))

vi.mock('./pages/Inbox', () => ({
  default: () => <div data-testid="inbox-page">Inbox page</div>,
}))

vi.mock('./modules/Notes', () => ({
  default: () => <div data-testid="notes-page">Notes page</div>,
}))

vi.mock('./modules/Tasks', () => ({
  default: () => <div data-testid="tasks-page">Tasks page</div>,
}))

vi.mock('./modules/Finance', () => ({
  default: () => <div data-testid="finance-page">Finance page</div>,
}))

vi.mock('./pages/Review', () => ({
  default: () => <div data-testid="review-page">Review page</div>,
}))

vi.mock('./pages/Settings', () => ({
  default: () => <div data-testid="settings-page">Settings page</div>,
}))

vi.mock('./pages/Login', () => ({
  default: () => <div data-testid="login-page">Login page</div>,
}))

vi.mock('./pages/Logs', async () => {
  const { useSearchParams } = await vi.importActual('react-router-dom')

  return {
    default: function LogsMock() {
      const [searchParams] = useSearchParams()
      return <div data-testid="logs-page">{searchParams.get('tab') || 'none'}</div>
    },
  }
})

import App from './App'

describe('App shell redirects', () => {
  beforeEach(() => {
    window.history.replaceState({}, '', '/')
  })

  afterEach(() => {
    window.history.replaceState({}, '', '/')
  })

  it('renders finance as a first-class route', async () => {
    window.history.replaceState({}, '', '/finance')
    renderWithProviders(<App />)

    expect(await screen.findByTestId('finance-page')).toHaveTextContent('Finance page')
  })

  it.each([
    ['/fitness', 'fitness'],
    ['/meals', 'meals'],
  ])('redirects %s into logs tab %s', async (legacyPath, expectedTab) => {
    window.history.replaceState({}, '', legacyPath)
    renderWithProviders(<App />)

    expect(await screen.findByTestId('logs-page')).toHaveTextContent(expectedTab)
  })
})
