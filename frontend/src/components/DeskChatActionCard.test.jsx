import { QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createQueryClient } from '@/lib/query'
import { mockJsonResponse } from '@/test/http'
import { renderWithProviders } from '@/test/test-utils'
import { DeskChatActionCard } from './DeskChatActionCard'

function renderActionCard(initialActions) {
  const queryClient = createQueryClient()
  return renderWithProviders(
    <QueryClientProvider client={queryClient}>
      <DeskChatActionCard ingestionId={1} initialActions={initialActions} />
    </QueryClientProvider>,
  )
}

describe('DeskChatActionCard', () => {
  beforeEach(() => {
    globalThis.fetch = vi.fn((url) => {
      if (url === '/api/inbox') return mockJsonResponse({ pending: [], recent: [] })
      return mockJsonResponse({ ok: true })
    })
  })

  it('labels editable staged action fields', () => {
    renderActionCard([
      {
        kind: 'task',
        type: 'general',
        content: 'Buy oat milk',
        due_date: '',
        recurrence_rule: '',
        subtasks: [],
      },
    ])

    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))

    expect(screen.getByLabelText('Task text')).toHaveValue('Buy oat milk')
    expect(screen.getByText('Task text')).toBeVisible()
    expect(screen.getByLabelText('Task type')).toBeInTheDocument()
    expect(screen.queryByRole('option', { name: 'Reminder' })).not.toBeInTheDocument()
    expect(screen.getByLabelText('Task due date')).toBeInTheDocument()
    expect(screen.getByLabelText('Task repeat rule')).toBeInTheDocument()
    expect(screen.getByText('Task repeat rule')).toBeVisible()
    expect(screen.getByPlaceholderText('monthly:1@09:00 or weekdays@08:30')).toBeInTheDocument()
    expect(screen.getByLabelText('Task subtasks')).toBeInTheDocument()
    const taskExpander = screen.getByRole('button', { name: /collapse task/i })
    expect(taskExpander).toHaveAttribute('aria-expanded', 'true')
    expect(taskExpander).toHaveClass('focus-visible:ring-2')
  })

  it('keeps editable field ids unique across staged action cards', () => {
    const queryClient = createQueryClient()
    const { container } = renderWithProviders(
      <QueryClientProvider client={queryClient}>
        <DeskChatActionCard
          ingestionId={1}
          initialActions={[{ kind: 'task', type: 'general', content: 'First task' }]}
        />
        <DeskChatActionCard
          ingestionId={2}
          initialActions={[{ kind: 'task', type: 'general', content: 'Second task' }]}
        />
      </QueryClientProvider>,
    )

    for (const editButton of screen.getAllByRole('button', { name: 'Edit' })) {
      fireEvent.click(editButton)
    }

    const ids = Array.from(container.querySelectorAll('[id]'), (element) => element.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(screen.getByLabelText('Task text', { selector: '#desk-chat-action-1-0-content' })).toHaveValue('First task')
    expect(screen.getByLabelText('Task text', { selector: '#desk-chat-action-2-0-content' })).toHaveValue('Second task')
  })

  it('uses reminder-specific labels for reminder drafts', () => {
    renderActionCard([
      {
        kind: 'reminder',
        content: 'Call dentist',
        due_date: '',
        recurrence_rule: '',
        subtasks: [],
      },
    ])

    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))

    expect(screen.getByLabelText('Reminder text')).toHaveValue('Call dentist')
    expect(screen.getByLabelText('Reminder due date')).toBeInTheDocument()
    expect(screen.getByLabelText('Reminder repeat rule')).toBeInTheDocument()
    expect(screen.getByLabelText('Reminder subtasks')).toBeInTheDocument()
    expect(screen.queryByLabelText('Task text')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /collapse reminder/i })).toHaveAttribute('aria-expanded', 'true')
  })

  it('shows update validation failures as alerts', async () => {
    globalThis.fetch = vi.fn((url, options = {}) => {
      if (url === '/api/inbox') return mockJsonResponse({ pending: [], recent: [] })
      if (url === '/api/inbox/1' && options.method === 'PATCH') {
        return mockJsonResponse({
          error: 'Validation failed',
          details: [{ field: 'body.draft_actions.0.recurrence_rule', message: 'Recurrence rule must be a valid schedule' }],
        }, { status: 400 })
      }
      return mockJsonResponse({ ok: true })
    })

    renderActionCard([
      {
        kind: 'task',
        type: 'general',
        content: 'Pay rent',
        due_date: '',
        recurrence_rule: 'weekly:1@09:00',
        subtasks: [],
      },
    ])

    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Recurrence rule must be a valid schedule')
  })

  it('shows apply validation failures as alerts', async () => {
    globalThis.fetch = vi.fn((url, options = {}) => {
      if (url === '/api/inbox') return mockJsonResponse({ pending: [], recent: [] })
      if (url === '/api/inbox/1/confirm' && options.method === 'POST') {
        return mockJsonResponse({
          error: 'Failed to apply capture',
          ingestion: { error_message: 'Recurrence rule must be a valid schedule' },
        }, { status: 422 })
      }
      return mockJsonResponse({ ok: true })
    })

    renderActionCard([
      {
        kind: 'expense',
        amount: 1200,
        recurrence_rule: 'weekly:1@09:00',
      },
    ])

    fireEvent.click(screen.getByRole('button', { name: 'Apply to workspace' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Recurrence rule must be a valid schedule')
  })
})
