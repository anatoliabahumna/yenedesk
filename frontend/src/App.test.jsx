import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App, { RouteErrorBoundary, RouteErrorFallback } from './App'

const appTestState = vi.hoisted(() => ({
  auth: {
    error: null,
    isAuthenticated: true,
    login: vi.fn(),
    logout: vi.fn(),
    status: 'authenticated',
  },
  throwTasks: false,
}))

vi.mock('./components/AuthProvider', () => ({
  AuthProvider: ({ children }) => <>{children}</>,
  useAuth: () => appTestState.auth,
}))

vi.mock('./components/Layout', async () => {
  const { Outlet } = await import('react-router-dom')
  return {
    default: () => (
      <div>
        <p>App shell</p>
        <Outlet />
      </div>
    ),
  }
})

vi.mock('./pages/Home', () => ({ default: () => <h1>Home route</h1> }))
vi.mock('./pages/Inbox', () => ({ default: () => <h1>Inbox route</h1> }))
vi.mock('./pages/Login', () => ({ default: () => <h1>Login route</h1> }))
vi.mock('./pages/Review', () => ({ default: () => <h1>Review route</h1> }))
vi.mock('./pages/Settings', () => ({ default: () => <h1>Settings route</h1> }))
vi.mock('./modules/Notes', () => ({ default: () => <h1>Notes route</h1> }))
vi.mock('./modules/Tasks', () => ({
  default: () => {
    if (appTestState.throwTasks) throw new Error('Tasks route failed')
    return <h1>Tasks route</h1>
  },
}))
vi.mock('./modules/Finance', () => ({ default: () => <h1>Finance route</h1> }))
vi.mock('./modules/Fitness', () => ({ default: () => <h1>Fitness route</h1> }))
vi.mock('./modules/Meals', () => ({ default: () => <h1>Meals route</h1> }))

function RouteContent({ shouldThrow = false }) {
  if (shouldThrow) {
    throw new Error('Chunk failed')
  }

  return <p>Route loaded</p>
}

describe('RouteErrorBoundary', () => {
  let consoleError

  beforeEach(() => {
    consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    consoleError.mockRestore()
  })

  it('renders recovery actions when a lazy route fails', () => {
    render(
      <RouteErrorBoundary resetKey="/tasks">
        <RouteContent shouldThrow />
      </RouteErrorBoundary>
    )

    expect(screen.getByRole('alert')).toHaveTextContent('Page failed to load')
    expect(screen.getByText('Something went wrong while opening this page. Reload the app, or go home and try again.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reload app' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Go home' })).toHaveAttribute('href', '/')
  })

  it('resets the error state after navigation changes', async () => {
    const { rerender } = render(
      <RouteErrorBoundary resetKey="/tasks">
        <RouteContent shouldThrow />
      </RouteErrorBoundary>
    )

    expect(screen.getByRole('alert')).toHaveTextContent('Page failed to load')

    rerender(
      <RouteErrorBoundary resetKey="/">
        <RouteContent />
      </RouteErrorBoundary>
    )

    await waitFor(() => expect(screen.getByText('Route loaded')).toBeInTheDocument())
  })
})

describe('RouteErrorFallback', () => {
  it('calls the retry action from the reload button', () => {
    const retry = vi.fn()

    render(<RouteErrorFallback onRetry={retry} />)
    fireEvent.click(screen.getByRole('button', { name: 'Reload app' }))

    expect(retry).toHaveBeenCalledTimes(1)
  })
})

describe('App routes', () => {
  beforeEach(() => {
    appTestState.auth = {
      error: null,
      isAuthenticated: true,
      login: vi.fn(),
      logout: vi.fn(),
      status: 'authenticated',
    }
    appTestState.throwTasks = false
    window.history.pushState({}, '', '/')
  })

  afterEach(() => {
    window.history.pushState({}, '', '/')
  })

  it('renders public login outside the authenticated shell', async () => {
    window.history.pushState({}, '', '/login')

    render(<App />)

    expect(await screen.findByRole('heading', { name: 'Login route' })).toBeInTheDocument()
    expect(screen.queryByText('App shell')).not.toBeInTheDocument()
  })

  it('keeps protected routes nested under the authenticated shell', async () => {
    window.history.pushState({}, '', '/tasks')

    render(<App />)

    expect(await screen.findByText('App shell')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Tasks route' })).toBeInTheDocument()
  })

  it('redirects protected routes to login when unauthenticated', async () => {
    appTestState.auth = {
      ...appTestState.auth,
      isAuthenticated: false,
      status: 'authenticated',
    }
    window.history.pushState({}, '', '/tasks')

    render(<App />)

    expect(await screen.findByRole('heading', { name: 'Login route' })).toBeInTheDocument()
    expect(screen.queryByText('App shell')).not.toBeInTheDocument()
  })

  it('renders the not-found route inside the authenticated shell', async () => {
    window.history.pushState({}, '', '/missing')

    render(<App />)

    expect(await screen.findByText('App shell')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Page not found' })).toBeInTheDocument()
  })

  it('keeps the app shell visible when a protected route fails', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    appTestState.throwTasks = true
    window.history.pushState({}, '', '/tasks')

    render(<App />)

    expect(await screen.findByText('App shell')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Page failed to load' })).toBeInTheDocument()
    expect(consoleError).toHaveBeenCalledWith(
      'Route render failed',
      expect.objectContaining({ route: '/tasks' }),
    )

    consoleError.mockRestore()
  })
})
