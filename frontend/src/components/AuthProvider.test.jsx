import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mockJsonResponse } from '@/test/http'
import { AuthProvider, useAuth } from './AuthProvider'

const supabaseMock = vi.hoisted(() => ({
  auth: {
    getSession: vi.fn(),
    onAuthStateChange: vi.fn(() => ({
      data: {
        subscription: {
          unsubscribe: vi.fn(),
        },
      },
    })),
    signOut: vi.fn(),
  },
}))

vi.mock('@/lib/supabase', () => ({
  isSupabaseConfigured: true,
  supabase: supabaseMock,
}))

function Probe() {
  const { status, error, session } = useAuth()
  return (
    <div>
      <span data-testid="status">{status}</span>
      <span data-testid="error">{error?.message || ''}</span>
      <span data-testid="email">{session?.email || ''}</span>
    </div>
  )
}

describe('AuthProvider session bootstrap', () => {
  let authStateCallback

  beforeEach(() => {
    authStateCallback = null
    supabaseMock.auth.getSession.mockResolvedValue({
      data: {
        session: {
          access_token: 'access-token',
          expires_at: 1_800_000_000,
          user: { id: 'user-1', email: 'user@example.com' },
        },
      },
      error: null,
    })
    supabaseMock.auth.onAuthStateChange.mockImplementation((callback) => {
      authStateCallback = callback
      return {
        data: {
          subscription: {
            unsubscribe: vi.fn(),
          },
        },
      }
    })
    supabaseMock.auth.signOut.mockResolvedValue({ error: null })
  })

  afterEach(() => {
    window.localStorage.clear()
    vi.unstubAllGlobals()
    vi.clearAllMocks()
  })

  it('keeps backend profile failures distinct from logged-out state', async () => {
    vi.stubGlobal('fetch', vi.fn(() => mockJsonResponse({ error: 'Backend unavailable' }, { status: 500 })))

    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    )

    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('error'))
    expect(screen.getByTestId('error')).toHaveTextContent('Backend unavailable')
  })

  it('treats a 401 profile response as unauthenticated', async () => {
    vi.stubGlobal('fetch', vi.fn(() => mockJsonResponse({ error: 'Authentication required' }, { status: 401 })))

    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    )

    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('unauthenticated'))
    expect(screen.getByTestId('error')).toHaveTextContent('')
  })

  it('reads the Supabase session and backend profile for authenticated users', async () => {
    vi.stubGlobal('fetch', vi.fn(() => mockJsonResponse({ id: 'user-1', email: 'profile@example.com' })))

    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    )

    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('authenticated'))
    expect(screen.getByTestId('email')).toHaveTextContent('profile@example.com')
    expect(fetch).toHaveBeenCalledWith('/api/auth/me', expect.objectContaining({
      headers: expect.objectContaining({
        Authorization: 'Bearer access-token',
      }),
    }))
  })

  it('clears persisted query snapshots when Supabase signs out', async () => {
    vi.stubGlobal('fetch', vi.fn(() => mockJsonResponse({ id: 'user-1', email: 'profile@example.com' })))

    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    )

    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('authenticated'))
    window.localStorage.setItem('yenedesk:query-cache:v2:user-1', '{"timestamp":1,"state":{"queries":[]}}')

    authStateCallback('SIGNED_OUT', null)

    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('unauthenticated'))
    expect(window.localStorage.getItem('yenedesk:query-cache:v2:user-1')).toBeNull()
  })

  it('uses explicit global scope when signing out', async () => {
    vi.stubGlobal('fetch', vi.fn(() => mockJsonResponse({ id: 'user-1', email: 'profile@example.com' })))

    function LogoutButton() {
      const { logout } = useAuth()
      return <button type="button" onClick={() => logout()}>Sign out</button>
    }

    render(
      <AuthProvider>
        <LogoutButton />
      </AuthProvider>,
    )

    await waitFor(() => expect(supabaseMock.auth.getSession).toHaveBeenCalled())
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }))

    await waitFor(() => expect(supabaseMock.auth.signOut).toHaveBeenCalledWith({ scope: 'global' }))
  })
})
