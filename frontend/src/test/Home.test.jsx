import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import Home from '@/pages/Home'
import { createQueryClient } from '@/lib/query'
import { mockJsonResponse } from '@/test/http'
import { renderWithProviders } from '@/test/test-utils'

function renderHome({ queryClient = createQueryClient() } = {}) {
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
            author: 'YeneDesk',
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
    expect(screen.getByRole('button', { name: 'Open inbox' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Open notes' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add task' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Open quick capture' })).toBeInTheDocument()
    expect(screen.getByText('Recent activity')).toBeInTheDocument()
    expect(screen.queryByText('Focus on the next useful step.')).not.toBeInTheDocument()
  })

  it('announces dashboard loading', () => {
    globalThis.fetch = vi.fn(() => new Promise(() => {}))

    renderHome()

    expect(screen.getByRole('status')).toHaveTextContent('Loading dashboard')
  })

  it('marks dashboard data issues as alerts', async () => {
    globalThis.fetch = vi.fn((url) => {
      if (url === '/api/dashboard/summary') {
        return mockJsonResponse({ error: 'Summary failed' }, { status: 500 })
      }
      if (url === '/api/dashboard/open-loops') {
        return mockJsonResponse({
          overdueTasks: 0,
          staleNotes: 0,
          unprocessedInbox: 0,
        })
      }
      return mockJsonResponse({ error: 'Unexpected URL' }, { status: 500 })
    })

    const noRetryClient = new QueryClient({
      defaultOptions: {
        queries: {
          retry: 0,
          refetchOnWindowFocus: false,
        },
      },
    })

    renderHome({ queryClient: noRetryClient })

    expect(await screen.findByRole('alert')).toHaveTextContent('Dashboard data issue')
  })

  it('gives empty Today states concrete next steps', async () => {
    globalThis.fetch = vi.fn((url) => {
      if (url === '/api/dashboard/summary') {
        return mockJsonResponse({
          weather: { location: 'Warsaw, PL', temp: '21°C', condition: 'Clear' },
          insights: {
            inbox: { count: 0, label: 'Inbox clear', sourceBreakdown: {} },
            finance: { spend7d: 0 },
            fitness: { sessions7d: 0, minutes7d: 0, goalMinutes: 150, paceLabel: '0 / 150 min' },
            meals: { planned7d: 0, ratioLabel: '0 / 7 planned' },
          },
          recentActivity: [],
          focusTasks: [],
          recentNotes: [],
          openInbox: [],
          modules: { notes: { todayJournal: null } },
        })
      }

      if (url === '/api/dashboard/open-loops') {
        return mockJsonResponse({
          overdueTasks: 0,
          staleNotes: 0,
          unprocessedInbox: 0,
        })
      }

      return mockJsonResponse({ error: 'Unexpected URL' }, { status: 500 })
    })

    renderHome()

    expect(await screen.findByText('No tasks queued. Add one when the next action is clear.')).toBeInTheDocument()
    expect(screen.getByText('No task is in focus.')).toBeInTheDocument()
    expect(screen.getByText('Complete a task to build the activity trail.')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('tab', { name: 'Loops' }))
    expect(await screen.findByText('No open loops. Capture follow-ups or undated tasks to start tracking them.')).toBeInTheDocument()
  })

  it('completes the Now task and refreshes dashboard data', async () => {
    const { toast } = renderHome()

    fireEvent.click(await screen.findByRole('button', { name: 'Complete "Deep work block"' }))

    await waitFor(() => {
      expect(toast.success).toHaveBeenCalledWith('Task completed')
    })
  })

  it('labels quick capture fields', async () => {
    renderHome()

    fireEvent.click(await screen.findByRole('button', { name: 'Capture anything…' }))

    expect(await screen.findByLabelText('Capture title')).toBeInTheDocument()
    expect(screen.getByLabelText('Capture details')).toBeInTheDocument()
  })

  it('keeps Today quick capture chips aligned with supported capture modes', async () => {
    renderHome()

    fireEvent.click(await screen.findByRole('tab', { name: 'Loops' }))
    await screen.findByText('Capture a task, focus item, reminder, note, or journal entry. It saves directly to the workspace.')
    expect(screen.getByText('reminder')).toBeInTheDocument()
    expect(screen.getByText('focus')).toBeInTheDocument()
    expect(screen.queryByText('tx')).not.toBeInTheDocument()
    expect(screen.queryByText('loop')).not.toBeInTheDocument()
  })

  it('gives custom Today action rows visible focus styles', async () => {
    renderHome()

    const marginNoteButton = await screen.findByRole('button', { name: /Jot a margin note/i })
    expect(marginNoteButton).toHaveClass('yd-focus-row')

    fireEvent.click(screen.getByRole('tab', { name: 'Loops' }))

    const loopCaptureButton = await screen.findByRole('button', { name: /Capture a task, focus item/i })
    expect(loopCaptureButton).toHaveClass('yd-focus-row')
  })

  it('supports keyboard navigation between Today views', async () => {
    renderHome()

    const deskTab = await screen.findByRole('tab', { name: 'Desk' })
    expect(deskTab).toHaveAttribute('aria-controls', 'today-desk-panel')
    expect(screen.getByRole('tabpanel')).toHaveAttribute('aria-labelledby', 'today-desk-tab')

    deskTab.focus()
    fireEvent.keyDown(screen.getByRole('tablist', { name: 'Today view' }), { key: 'ArrowRight' })

    expect(screen.getByRole('tab', { name: 'Ledger' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tabpanel')).toHaveAttribute('aria-labelledby', 'today-ledger-tab')
  })
})
