import { QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, screen, waitFor } from '@testing-library/react'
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
  globalThis.fetch = vi.fn((url, options = {}) => {
    if (url === '/api/inbox') return mockJsonResponse(data)
    if (url === '/api/inbox/1/confirm' && options.method === 'POST') return mockJsonResponse({ ok: true })
    if (url === '/api/inbox/1/cancel' && options.method === 'POST') return mockJsonResponse({ ok: true })
    if (url === '/api/inbox/2/confirm' && options.method === 'POST') return mockJsonResponse({ ok: true })
    if (url === '/api/inbox/2/cancel' && options.method === 'POST') return mockJsonResponse({ ok: true })
    return mockJsonResponse({ error: 'Unexpected URL' }, { status: 500 })
  })
}

function mockPendingInboxResponse() {
  globalThis.fetch = vi.fn(() => new Promise(() => {}))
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

    expect(await screen.findAllByText('Buy oat milk tomorrow')).toHaveLength(2)
    expect(screen.getByText('Task · Buy oat milk')).toBeInTheDocument()
  })

  it('announces the loading state', () => {
    mockPendingInboxResponse()

    renderInbox()

    expect(screen.getByRole('status')).toHaveTextContent('Loading inbox captures')
  })

  it('labels editable draft action fields', async () => {
    renderInbox()

    fireEvent.click(await screen.findByRole('button', { name: /edit/i }))

    expect(await screen.findByLabelText('Task text')).toHaveValue('Buy oat milk')
    expect(screen.getByText('Task text')).toBeVisible()
    expect(screen.getByLabelText('Task type')).toBeInTheDocument()
    expect(screen.getByLabelText('Task due date')).toBeInTheDocument()
    expect(screen.getByLabelText('Task repeat rule')).toBeInTheDocument()
    expect(screen.getByText('Task repeat rule')).toBeVisible()
    expect(screen.getByPlaceholderText('monthly:1@09:00 or weekdays@08:30')).toBeInTheDocument()
    expect(screen.getByLabelText('Task subtasks')).toBeInTheDocument()
  })

  it('shows capture apply validation details from the failed ingestion', async () => {
    mockInboxResponse({
      pending: [
        {
          id: 1,
          raw_text: 'Repeat rent',
          provider: 'telegram',
          created_at: '2026-05-15T09:00:00.000Z',
          draft_actions: [{ kind: 'expense', amount: 1200, recurrence_rule: 'weekly:1@09:00' }],
        },
      ],
      recent: [],
    })
    globalThis.fetch.mockImplementation((url, options = {}) => {
      if (url === '/api/inbox') {
        return mockJsonResponse({
          pending: [
            {
              id: 1,
              raw_text: 'Repeat rent',
              provider: 'telegram',
              created_at: '2026-05-15T09:00:00.000Z',
              draft_actions: [{ kind: 'expense', amount: 1200, recurrence_rule: 'weekly:1@09:00' }],
            },
          ],
          recent: [],
        })
      }
      if (url === '/api/inbox/1/confirm' && options.method === 'POST') {
        return mockJsonResponse({
          error: 'Failed to apply capture',
          ingestion: { error_message: 'Recurrence rule must be a valid schedule' },
        }, { status: 422 })
      }
      return mockJsonResponse({ error: 'Unexpected URL' }, { status: 500 })
    })

    const { toast } = renderInbox()

    fireEvent.click(await screen.findByRole('button', { name: /confirm/i }))

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith('Apply failed', 'Recurrence rule must be a valid schedule')
    })
  })

  it('renders the empty inbox state when there are no captures', async () => {
    mockInboxResponse({ pending: [], recent: [] })

    renderInbox()

    expect(await screen.findByText('No pending or recent captures.')).toBeInTheDocument()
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

  it('supports keyboard select, apply, and reject', async () => {
    mockInboxResponse({
      pending: [
        {
          id: 1,
          raw_text: 'Buy oat milk tomorrow',
          provider: 'telegram',
          created_at: '2026-05-15T09:00:00.000Z',
          draft_actions: [{ kind: 'task', content: 'Buy oat milk' }],
        },
        {
          id: 2,
          raw_text: 'Log lunch receipt',
          provider: 'email',
          created_at: '2026-05-15T10:00:00.000Z',
          draft_actions: [{ kind: 'expense', amount: 18 }],
        },
      ],
      recent: [],
    })
    const fetchMock = globalThis.fetch

    renderInbox()

    expect(await screen.findByRole('button', { name: /log lunch receipt/i })).toBeInTheDocument()
    const firstRow = screen.getByRole('button', { name: /buy oat milk tomorrow/i })
    firstRow.focus()
    fireEvent.keyDown(firstRow, { key: 'j' })
    const secondRow = screen.getByRole('button', { name: /log lunch receipt/i })
    await waitFor(() => expect(secondRow).toHaveAttribute('aria-current', 'true'))
    await waitFor(() => expect(secondRow).toHaveFocus())

    fireEvent.keyDown(secondRow, { key: 'a' })
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/inbox/2/confirm', expect.objectContaining({ method: 'POST' })))

    fireEvent.keyDown(secondRow, { key: 'k' })
    await waitFor(() => expect(firstRow).toHaveAttribute('aria-current', 'true'))
    await waitFor(() => expect(firstRow).toHaveFocus())

    fireEvent.keyDown(firstRow, { key: 'r' })
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/inbox/1/cancel', expect.objectContaining({ method: 'POST' })))
  })
})
