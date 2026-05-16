import { QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import Notes from '@/modules/Notes'
import { apiJsonRequest } from '@/lib/api'
import { createQueryClient } from '@/lib/query'
import { renderWithProviders } from '@/test/test-utils'

vi.mock('@/lib/api', () => ({
  apiJson: vi.fn(),
  apiJsonRequest: vi.fn(),
  apiRequest: vi.fn(),
}))

const notesFixture = [
  {
    id: 1,
    title: 'Daily Journal',
    content: '<p>Reflection only</p>',
    kind: 'journal',
    is_pinned: 0,
    is_dashboard_pinned: 0,
    tags: [],
    created_at: '2026-05-14T09:00:00.000Z',
    updated_at: '2026-05-14T09:00:00.000Z',
  },
  {
    id: 2,
    title: 'Indexed Note',
    content: '<p>Needle content</p>',
    kind: 'note',
    is_pinned: 0,
    is_dashboard_pinned: 0,
    tags: [],
    created_at: '2026-05-15T09:00:00.000Z',
    updated_at: '2026-05-15T09:00:00.000Z',
  },
]

function renderNotes() {
  const queryClient = createQueryClient()

  return renderWithProviders(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <Notes />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('Notes', () => {
  beforeEach(() => {
    apiJsonRequest.mockImplementation((url) => {
      if (url === '/api/notes/tags') return Promise.resolve([])
      if (url.startsWith('/api/notes/search')) {
        return Promise.resolve({
          results: [
            {
              id: 2,
              title: 'Indexed Note',
              snippet: 'Needle',
              updated_at: '2026-05-15T09:00:00.000Z',
            },
          ],
        })
      }
      if (url === '/api/notes') return Promise.resolve(notesFixture)
      return Promise.reject(new Error(`Unexpected URL: ${url}`))
    })
  })

  it('renders notes from the page list fixture', async () => {
    renderNotes()

    expect(await screen.findAllByText('Daily Journal')).not.toHaveLength(0)
    expect(screen.getAllByText('Indexed Note')).not.toHaveLength(0)
  })

  it('filters the rendered result set by note kind', async () => {
    renderNotes()

    expect(await screen.findByText('Indexed Note')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('tab', { name: /Journals/i }))

    expect(screen.getAllByText('Daily Journal')).not.toHaveLength(0)
    expect(screen.queryByText('Indexed Note')).not.toBeInTheDocument()
  })

  it('uses the backend notes search endpoint when a query is entered', async () => {
    renderNotes()

    expect(await screen.findAllByText('Daily Journal')).not.toHaveLength(0)

    fireEvent.change(screen.getByPlaceholderText(/search notes/i), {
      target: { value: 'needle' },
    })

    await waitFor(() =>
      expect(apiJsonRequest).toHaveBeenCalledWith(
        '/api/notes/search?q=needle&limit=50',
        expect.any(Object),
        'Failed to search notes',
      ),
    )

    await waitFor(() => expect(screen.queryByText('Daily Journal')).not.toBeInTheDocument())
    expect(screen.getAllByText('Indexed Note')).not.toHaveLength(0)
  })

  it('renders list and editor panes at desktop structure', async () => {
    renderNotes()

    expect(await screen.findByLabelText('Note list pane')).toBeInTheDocument()
    expect(screen.getByLabelText('Note editor pane')).toBeInTheDocument()
    expect(screen.getByTestId('notes-two-pane')).toHaveClass('lg:grid-cols-[minmax(18rem,0.82fr)_minmax(0,1.18fr)]')
  })
})
