import { QueryClientProvider } from '@tanstack/react-query'
import { screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import Inbox from '@/pages/Inbox'
import { createQueryClient } from '@/lib/query'
import { mockJsonResponse } from '@/test/http'
import { renderWithProviders } from '@/test/test-utils'

function renderInbox() {
  const queryClient = createQueryClient()

  return renderWithProviders(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <Inbox />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

function mockInboxResponse(data) {
  globalThis.fetch = vi.fn((url) => {
    if (url === '/api/inbox') return mockJsonResponse(data)
    return mockJsonResponse({ error: 'Unexpected URL' }, { status: 500 })
  })
}

describe('Inbox', () => {
  beforeEach(() => {
    mockInboxResponse({
      pending: [
        {
          id: 1,
          raw_text: 'Buy oat milk tomorrow',
          provider: 'telegram',
          created_at: '2026-05-15T09:00:00.000Z',
          draft_actions: [
            {
              kind: 'task',
              type: 'general',
              content: 'Buy oat milk',
            },
          ],
        },
      ],
      recent: [],
    })
  })

  it('renders pending ingestions from the inbox API', async () => {
    renderInbox()

    expect(await screen.findByText('Buy oat milk tomorrow')).toBeInTheDocument()
    expect(screen.getByText('Task · Buy oat milk')).toBeInTheDocument()
  })

  it('renders the empty inbox state when there are no captures', async () => {
    mockInboxResponse({ pending: [], recent: [] })

    renderInbox()

    expect(await screen.findByText('No pending or recent captures are available.')).toBeInTheDocument()
  })

  it('renders recent ingestion activity', async () => {
    mockInboxResponse({
      pending: [],
      recent: [
        {
          id: 2,
          raw_text: 'Logged the grocery receipt',
          status: 'confirmed',
          created_at: '2026-05-15T10:00:00.000Z',
          draft_actions: [{ kind: 'expense', amount: 32 }],
        },
      ],
    })

    renderInbox()

    expect(await screen.findByText('Logged the grocery receipt')).toBeInTheDocument()
    expect(screen.getByText(/confirmed/i)).toBeInTheDocument()
  })
})
