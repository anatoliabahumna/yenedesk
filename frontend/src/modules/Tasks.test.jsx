import { QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ToastContext } from '@/components/ui/use-toast'
import { createQueryClient } from '@/lib/query'
import { mockJsonResponse } from '@/test/http'
import { createToastMock } from '@/test/test-utils'
import Tasks from './Tasks'

function renderTasks({ toast = createToastMock() } = {}) {
  const queryClient = createQueryClient()

  const Wrapper = ({ children }) => (
    <QueryClientProvider client={queryClient}>
      <ToastContext.Provider value={{ toast, removeToast: vi.fn() }}>
        {children}
      </ToastContext.Provider>
    </QueryClientProvider>
  )

  return {
    ...render(<Tasks />, { wrapper: Wrapper }),
    queryClient,
    toast,
  }
}

const todayTasks = [
  {
    id: 1,
    content: 'First task',
    due_date: null,
    recurrence_rule: null,
    is_completed: 0,
    subtask_count: 0,
    completed_subtask_count: 0,
  },
  {
    id: 2,
    content: 'Second task',
    due_date: null,
    recurrence_rule: null,
    is_completed: 0,
    subtask_count: 0,
    completed_subtask_count: 0,
  },
]

describe('Tasks', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('rolls back optimistic completion and names the failed action', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(mockJsonResponse(todayTasks))
      .mockRejectedValueOnce(new Error('network down'))
      .mockResolvedValueOnce(mockJsonResponse(todayTasks))
    vi.stubGlobal('fetch', fetchMock)

    const { toast } = renderTasks()

    fireEvent.click(await screen.findByRole('button', { name: 'Complete First task' }))

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith("Task wasn't completed", 'network down')
    })
    expect(screen.getByRole('button', { name: 'Complete First task' })).toBeInTheDocument()
  })

  it('supports keyboard reorder with optimistic order update', async () => {
    const reorderedTasks = [todayTasks[1], todayTasks[0]]
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(mockJsonResponse(todayTasks))
      .mockResolvedValueOnce(mockJsonResponse({ ok: true }))
      .mockResolvedValueOnce(mockJsonResponse(reorderedTasks))
    vi.stubGlobal('fetch', fetchMock)

    renderTasks()

    const firstRow = await screen.findByRole('listitem', { name: 'Task: First task' })
    fireEvent.keyDown(firstRow, { key: 'ArrowDown', altKey: true })

    await waitFor(() => {
      const rows = screen.getAllByRole('listitem')
      expect(within(rows[0]).getByText('Second task')).toBeInTheDocument()
      expect(within(rows[1]).getByText('First task')).toBeInTheDocument()
    })

    const [, reorderCall] = fetchMock.mock.calls
    expect(reorderCall[0]).toBe('/api/tasks/order')
    expect(JSON.parse(reorderCall[1].body)).toEqual({ view: 'today', ids: [2, 1] })
  })
})
