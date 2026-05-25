import { render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mockJsonResponse } from '@/test/http'
import { AuthProvider, useAuth } from './AuthProvider'

function Probe() {
  const { status, error } = useAuth()
  return (
    <div>
      <span data-testid="status">{status}</span>
      <span data-testid="error">{error?.message || ''}</span>
    </div>
  )
}

describe('AuthProvider session bootstrap', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('keeps backend session failures distinct from logged-out state', async () => {
    vi.stubGlobal('fetch', vi.fn(() => mockJsonResponse({ error: 'Backend unavailable' }, { status: 500 })))

    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    )

    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('error'))
    expect(screen.getByTestId('error')).toHaveTextContent('Backend unavailable')
  })

  it('treats a 401 session response as unauthenticated', async () => {
    vi.stubGlobal('fetch', vi.fn(() => mockJsonResponse({ error: 'Authentication required' }, { status: 401 })))

    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    )

    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('unauthenticated'))
    expect(screen.getByTestId('error')).toHaveTextContent('')
  })
})
