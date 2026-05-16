import { QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import Home from '@/pages/Home'
import { createQueryClient } from '@/lib/query'
import { mockJsonResponse } from '@/test/http'
import { renderWithProviders } from '@/test/test-utils'

function renderHome() {
  const queryClient = createQueryClient()

  return renderWithProviders(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <Home />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('Home', () => {
  beforeEach(() => {
    globalThis.ResizeObserver = class ResizeObserver {
      observe() {}
      unobserve() {}
      disconnect() {}
    }

    globalThis.fetch = vi.fn((url) => {
      if (url === '/api/dashboard/summary') {
        return mockJsonResponse({
          weather: {
            location: 'Warsaw, PL',
            temp: '21°C',
            condition: 'Clear',
          },
          quote: {
            text: 'Focus on the next useful step.',
            author: 'Yene Desk',
            source: 'Fallback',
            sourceUrl: '',
          },
          insights: {
            inbox: { count: 0, label: 'Inbox clear', sourceBreakdown: {} },
            finance: { spend7d: 12.5 },
            fitness: { sessions7d: 1, minutes7d: 30, goalMinutes: 150, paceLabel: '30 / 150 min' },
            meals: { planned7d: 2, ratioLabel: '2 / 7 planned' },
          },
          recentActivity: [
            { id: 'task-1', title: 'Deep work block', timestamp: '2026-05-15T08:00:00.000Z', route: '/tasks', module: 'tasks' },
          ],
          moduleArtifacts: {
            today: { dateLabel: '2026-05-15', weatherLabel: '21°C Clear' },
          },
          focusTasks: [
            {
              id: 1,
              content: 'Deep work block',
              type: 'focus',
              is_completed: 0,
              due_date: '2026-05-15',
              created_at: '2026-05-15T08:00:00.000Z',
            },
          ],
          recentNotes: [],
          openInbox: [],
          modules: {
            notes: {
              todayJournal: null,
            },
          },
          weekly: {
            spend: {
              expense: 12.5,
              income: 0,
              transactionCount: 1,
            },
            workouts: {
              count: 1,
              minutes: 30,
            },
            mealsLogged: 2,
          },
          dailySpend: [
            { date: '2026-05-09', expense: 12.5, income: 0 },
          ],
          dailyMealCount: [
            { date: '2026-05-09', count: 1 },
          ],
        })
      }

      if (url === '/api/dashboard/open-loops') {
        return mockJsonResponse({
          overdueTasks: 0,
          staleNotes: 0,
          unprocessedInbox: 0,
        })
      }

      if (url === '/api/tasks/1/toggle') {
        return mockJsonResponse({ ok: true })
      }

      return mockJsonResponse({ error: 'Unexpected URL' }, { status: 500 })
    })
  })

  it('renders the Today workshop regions without the daily quote', async () => {
    renderHome()

    expect(await screen.findAllByText('Deep work block')).not.toHaveLength(0)
    expect(screen.getByRole('banner')).toHaveTextContent('Today')
    const signals = screen.getByLabelText('Today signals')
    expect(signals).toBeInTheDocument()
    expect(within(signals).getByLabelText('Spend')).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Inbox' })).toBeInTheDocument()
    expect(screen.getByText('Recent activity')).toBeInTheDocument()
    expect(screen.queryByText('Focus on the next useful step.')).not.toBeInTheDocument()
  })

  it('completes the Now task and refreshes dashboard data', async () => {
    const { toast } = renderHome()

    fireEvent.click(await screen.findByRole('button', { name: 'Complete "Deep work block"' }))

    await waitFor(() => {
      expect(toast.success).toHaveBeenCalledWith('Done.')
    })
  })
})
