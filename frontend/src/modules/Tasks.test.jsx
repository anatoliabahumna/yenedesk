import { QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ToastContext } from '@/components/ui/use-toast'
import { DeskChatContext } from '@/contexts/deskChatContextValue'
import { createQueryClient } from '@/lib/query'
import { mockJsonResponse } from '@/test/http'
import { createToastMock } from '@/test/test-utils'
import Tasks from './Tasks'

function renderTasks({ toast = createToastMock(), deskChat = null } = {}) {
  const queryClient = createQueryClient()

  const Wrapper = ({ children }) => (
    <QueryClientProvider client={queryClient}>
      <ToastContext.Provider value={{ toast, removeToast: vi.fn() }}>
        <DeskChatContext.Provider value={deskChat}>
          {children}
        </DeskChatContext.Provider>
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

function taskRows() {
  return within(screen.getByRole('list', { name: "Today's tasks" })).getAllByRole('listitem')
}

describe('Tasks', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    delete window.__YENEDESK_CONFIG__
  })

  it('announces the loading state', () => {
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})))

    renderTasks()

    expect(screen.getByRole('status')).toHaveTextContent('Loading tasks')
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
    expect(screen.getByText("Today's tasks")).toBeInTheDocument()
    expect(screen.getByRole('list', { name: "Today's tasks" })).toBeInTheDocument()
    fireEvent.keyDown(firstRow, { key: 'ArrowDown', altKey: true })

    await waitFor(() => {
      const rows = taskRows()
      expect(within(rows[0]).getByText('Second task')).toBeInTheDocument()
      expect(within(rows[1]).getByText('First task')).toBeInTheDocument()
    })

    const [, reorderCall] = fetchMock.mock.calls
    expect(reorderCall[0]).toBe('/api/tasks/order')
    expect(JSON.parse(reorderCall[1].body)).toEqual({ view: 'today', ids: [2, 1] })
  })

  it('supports row selection and keyboard actions', async () => {
    const fetchMock = vi.fn((url, options = {}) => {
      if (String(url).startsWith('/api/tasks?')) return mockJsonResponse(todayTasks)
      if (url === '/api/tasks/2/complete') return mockJsonResponse({ ...todayTasks[1], is_completed: 1 })
      if (url === '/api/tasks/1') {
        if (options.method === 'PATCH') return mockJsonResponse({ ...todayTasks[0], content: 'First task edited' })
        if (options.method === 'DELETE') return mockJsonResponse({})
      }
      return mockJsonResponse({ ok: true })
    })
    vi.stubGlobal('fetch', fetchMock)

    renderTasks()

    await screen.findByRole('listitem', { name: 'Task: First task' })
    const rows = taskRows()
    expect(rows[0]).toHaveAttribute('aria-current', 'true')

    fireEvent.keyDown(window, { key: 'j' })
    await waitFor(() => expect(taskRows()[1]).toHaveAttribute('aria-current', 'true'))
    await waitFor(() => expect(taskRows()[1]).toHaveFocus())

    fireEvent.keyDown(window, { key: 'k' })
    await waitFor(() => expect(taskRows()[0]).toHaveAttribute('aria-current', 'true'))
    await waitFor(() => expect(taskRows()[0]).toHaveFocus())

    fireEvent.keyDown(window, { key: 'e' })
    expect(screen.getByLabelText('Task')).toHaveValue('First task')

    fireEvent.keyDown(window, { key: 'n' })
    expect(screen.getByLabelText('Task')).toHaveFocus()
    expect(screen.getByLabelText('Task')).toHaveValue('')

    fireEvent.keyDown(window, { key: 'j' })
    fireEvent.keyDown(window, { key: 'x' })
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/tasks/2/complete', expect.objectContaining({ method: 'PATCH' })))

    fireEvent.keyDown(window, { key: 'k' })
    fireEvent.keyDown(window, { key: 'd' })
    expect(await screen.findByText('Delete "First task"? This cannot be undone.')).toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalledWith('/api/tasks/1', expect.objectContaining({ method: 'DELETE' }))
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/tasks/1', expect.objectContaining({ method: 'DELETE' })))

    screen.getByLabelText('Task').blur()
    fireEvent.keyDown(window, { key: '/' })
    await waitFor(() => expect(screen.getByLabelText('Find older tasks')).toHaveFocus())
  })

  it('opens footer Ask with the selected task context', async () => {
    const fetchMock = vi.fn(() => mockJsonResponse(todayTasks))
    vi.stubGlobal('fetch', fetchMock)
    const openWithSeed = vi.fn()

    renderTasks({
      deskChat: {
        openWithSeed,
      },
    })

    await screen.findByRole('listitem', { name: 'Task: First task' })
    fireEvent.keyDown(taskRows()[0], { key: 'j' })
    await waitFor(() => expect(taskRows()[1]).toHaveAttribute('aria-current', 'true'))
    await waitFor(() => expect(taskRows()[1]).toHaveFocus())
    fireEvent.click(screen.getByRole('button', { name: 'Ask Desk Chat about the selected task…' }))

    expect(openWithSeed).toHaveBeenCalledWith({
      ref: {
        module: 'tasks',
        id: 2,
        title: 'Second task',
        raw: todayTasks[1],
      },
      prompt: 'Help me plan this task: Second task',
    })
  })

  it('hides recurrence controls and omits recurrence payloads when disabled by runtime config', async () => {
    window.__YENEDESK_CONFIG__ = { features: { recurrence: false } }
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(mockJsonResponse([]))
      .mockResolvedValueOnce(mockJsonResponse({
        id: 3,
        content: 'Cloud task',
        due_date: null,
        recurrence_rule: null,
        is_completed: 0,
        subtask_count: 0,
        completed_subtask_count: 0,
      }))
      .mockResolvedValue(mockJsonResponse([]))
    vi.stubGlobal('fetch', fetchMock)

    renderTasks()

    await screen.findByText('No tasks due today.')
    expect(screen.queryByLabelText('Repeat')).not.toBeInTheDocument()
    expect(screen.getByText('Recurring tasks are unavailable during the cloud beta.')).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Task'), { target: { value: 'Cloud task' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))

    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/tasks', expect.objectContaining({ method: 'POST' })))
    const createCall = fetchMock.mock.calls.find(([url, options]) => url === '/api/tasks' && options?.method === 'POST')
    expect(JSON.parse(createCall[1].body)).toEqual({
      content: 'Cloud task',
      due_date: null,
      recurrence_rule: null,
      type: 'general',
    })
  })
})
