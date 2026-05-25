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

vi.mock('./modules/Fitness', () => ({
  default: () => <div data-testid="fitness-page">Fitness page</div>,
}))

vi.mock('./modules/Meals', () => ({
  default: () => <div data-testid="meals-page">Meals page</div>,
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

  it('renders fitness as a first-class route', async () => {
    window.history.replaceState({}, '', '/fitness')
    renderWithProviders(<App />)

    expect(await screen.findByTestId('fitness-page')).toHaveTextContent('Fitness page')
  })

  it('renders meals as a first-class route', async () => {
    window.history.replaceState({}, '', '/meals')
    renderWithProviders(<App />)

    expect(await screen.findByTestId('meals-page')).toHaveTextContent('Meals page')
  })

  it('renders an authenticated not-found state for unknown routes', async () => {
    window.history.replaceState({}, '', '/missing-route')
    renderWithProviders(<App />)

    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument()
  })
})
