import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  CalendarClock,
  Check,
  ChevronDown,
  ChevronUp,
  Clock3,
  GripVertical,
  Plus,
  Repeat2,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react'
import { useDeskChatContext } from '@/contexts/DeskChatContext'
import { Masthead } from '@/components/app/Masthead'
import { SegmentedControl } from '@/components/app/SegmentedControl'
import { WeekRibbon } from '@/components/data/WeekRibbon'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { KbdChip } from '@/components/ui/kbd-chip'
import { ListRow } from '@/components/ui/list-row'
import { Select } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { Surface } from '@/components/ui/surface'
import { Textarea } from '@/components/ui/textarea'
import { Toolbar } from '@/components/ui/toolbar'
import { useToast } from '@/components/ui/use-toast'
import { apiJsonRequest, apiRequest } from '@/lib/api'
import { formatRelativeDate } from '@/lib/formatters'
import { queryKeys } from '@/lib/query'

const VIEWS = [
  { id: 'today', label: 'Today' },
  { id: 'upcoming', label: 'Upcoming' },
  { id: 'done', label: 'Done' },
  { id: 'all', label: 'All' },
]

const REPEAT_OPTIONS = [
  { value: '', label: 'Never' },
  { value: 'daily@09:00', label: 'Daily' },
  { value: 'weekdays@09:00', label: 'Weekdays' },
  { value: 'weekly:mon@09:00', label: 'Weekly' },
  { value: `monthly:${1}@09:00`, label: 'Monthly' },
  { value: 'yearly:1-1@09:00', label: 'Yearly' },
]

function recurrenceLabel(rule) {
  if (!rule) return ''
  if (rule.startsWith('daily')) return 'Every day'
  if (rule.startsWith('weekdays')) return 'Every weekday'
  if (rule.startsWith('weekly')) return 'Weekly'
  if (rule.startsWith('monthly')) return 'Monthly'
  if (rule.startsWith('yearly')) return 'Yearly'
  return rule
}

function duePreview(value) {
  const text = String(value || '').trim()
  if (!text) return ''
  if (/^\d{4}-\d{2}-\d{2}/.test(text)) return text.slice(0, 10)
  return text
}

function snoozeText(option) {
  const date = new Date()
  if (option === 'tonight') date.setHours(20, 0, 0, 0)
  if (option === 'tomorrow') {
    date.setDate(date.getDate() + 1)
    date.setHours(9, 0, 0, 0)
  }
  if (option === 'weekend') {
    const day = date.getDay()
    const delta = day === 6 ? 7 : (6 - day + 7) % 7
    date.setDate(date.getDate() + delta)
    date.setHours(9, 0, 0, 0)
  }
  if (option === 'next-week') {
    const day = date.getDay()
    const delta = ((1 - day + 7) % 7) || 7
    date.setDate(date.getDate() + delta)
    date.setHours(9, 0, 0, 0)
  }
  return date.toISOString()
}

function isInteractiveTarget(target) {
  return target instanceof HTMLElement && Boolean(target.closest('input, textarea, select, button, [contenteditable="true"]'))
}

function snapshotTaskQueries(queryClient) {
  return queryClient.getQueriesData({ queryKey: queryKeys.tasksRoot })
}

function rollbackTaskQueries(queryClient, snapshot) {
  for (const [queryKey, data] of snapshot || []) {
    queryClient.setQueryData(queryKey, data)
  }
}

function updateTaskQueries(queryClient, updater) {
  for (const [queryKey, data] of queryClient.getQueriesData({ queryKey: queryKeys.tasksRoot })) {
    if (Array.isArray(data)) {
      queryClient.setQueryData(queryKey, updater(data, queryKey))
    }
  }
}

function sameTaskId(left, right) {
  return String(left) === String(right)
}

function startOfToday() {
  const now = new Date()
  return new Date(now.getFullYear(), now.getMonth(), now.getDate())
}

function dateOnly(value) {
  if (!value) return null
  const date = new Date(String(value).length === 10 ? `${value}T12:00:00` : value)
  if (Number.isNaN(date.getTime())) return null
  return new Date(date.getFullYear(), date.getMonth(), date.getDate())
}

function dueState(task) {
  const dueDate = dateOnly(task.due_date)
  if (!dueDate || task.is_completed) return null
  const today = startOfToday()
  if (dueDate < today) return 'overdue'
  if (dueDate.getTime() === today.getTime()) return 'today'
  return 'upcoming'
}

function taskAccentClass(task) {
  const state = dueState(task)
  if (state === 'overdue') return 'border-l-[3px] border-l-destructive'
  if (state === 'today') return 'border-l-[3px] border-l-sun'
  return 'border-l-[3px] border-l-transparent'
}

function buildWeekRibbon(tasks) {
  const today = startOfToday()
  const mondayOffset = (today.getDay() + 6) % 7
  const monday = new Date(today)
  monday.setDate(today.getDate() - mondayOffset)

  return Array.from({ length: 7 }).map((_, index) => {
    const date = new Date(monday)
    date.setDate(monday.getDate() + index)
    const dayTasks = tasks.filter((task) => {
      const dueDate = dateOnly(task.due_date)
      return dueDate && dueDate.getTime() === date.getTime()
    })

    if (!dayTasks.length) return { state: 'empty' }
    if (dayTasks.every((task) => task.is_completed)) return { state: 'done' }
    if (dayTasks.some((task) => task.is_completed)) return { state: 'partial' }
    return { state: date < today ? 'missed' : 'partial' }
  })
}

async function fetchTasks({ view, search }) {
  const params = new URLSearchParams({ view })
  if (view === 'all' && search.trim()) params.set('q', search.trim())
  const data = await apiJsonRequest(`/api/tasks?${params.toString()}`, {}, 'Failed to load tasks')
  return Array.isArray(data) ? data : []
}

function TaskRow({
  task,
  index,
  count,
  canReorder,
  selected,
  isDragging,
  onComplete,
  onDelete,
  onSnooze,
  onSubtask,
  onMove,
  onDragStart,
  onDragEnd,
  onDropTask,
}) {
  const [subtaskText, setSubtaskText] = useState('')
  const completed = Boolean(task.is_completed)
  const hintId = `task-${task.id}-reorder-hint`

  let openWithSeed = null
  try {
    const context = useDeskChatContext()
    openWithSeed = context.openWithSeed
  } catch (e) {
    // Ignored in test environment without provider
  }

  return (
    <ListRow
      className={`items-start p-4 outline-none ${taskAccentClass(task)} ${selected ? 'border-sky/50 bg-sky-soft/70' : ''} ${isDragging ? 'border-primary/60 bg-primary/5' : ''}`}
      role="listitem"
      tabIndex={0}
      aria-selected={selected ? 'true' : undefined}
      aria-label={`Task: ${task.content}`}
      aria-describedby={canReorder ? hintId : undefined}
      draggable={canReorder}
      onKeyDown={(event) => {
        if (!canReorder || isInteractiveTarget(event.target)) return
        if (event.altKey && event.key === 'ArrowUp') {
          event.preventDefault()
          onMove(index, -1)
        }
        if (event.altKey && event.key === 'ArrowDown') {
          event.preventDefault()
          onMove(index, 1)
        }
      }}
      onDragStart={(event) => {
        if (!canReorder) return
        event.dataTransfer.effectAllowed = 'move'
        event.dataTransfer.setData('text/plain', String(task.id))
        onDragStart(task.id)
      }}
      onDragOver={(event) => {
        if (!canReorder) return
        event.preventDefault()
        event.dataTransfer.dropEffect = 'move'
      }}
      onDrop={(event) => {
        if (!canReorder) return
        event.preventDefault()
        const sourceId = event.dataTransfer.getData('text/plain')
        onDropTask(sourceId, task.id)
      }}
      onDragEnd={onDragEnd}
    >
      {canReorder ? (
        <span id={hintId} className="sr-only">
          Use Alt+Up or Alt+Down to reorder this task. Drag also works.
        </span>
      ) : null}

      <div className="flex items-start gap-3">
        {canReorder ? (
          <div className="mt-1 flex h-8 w-6 shrink-0 items-center justify-center text-muted-foreground" aria-hidden="true">
            <GripVertical className="h-4 w-4" />
          </div>
        ) : null}

        <button
          type="button"
          onClick={() => onComplete(task, !completed)}
          className={`mt-1 flex h-5 w-5 shrink-0 items-center justify-center rounded border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${completed ? 'border-primary bg-primary text-primary-foreground' : 'border-border hover:border-primary'}`}
          aria-label={completed ? `Mark ${task.content} open` : `Complete ${task.content}`}
        >
          {completed ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : null}
        </button>

        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <p className={`min-w-0 flex-1 text-sm font-semibold text-foreground ${completed ? 'line-through text-muted-foreground' : ''}`}>
              {task.content}
            </p>
            {task.due_date ? (
              <span className="inline-flex items-center gap-1 rounded-md border border-border bg-muted px-2 py-1 text-xs text-muted-foreground">
                <CalendarClock className="h-3 w-3" aria-hidden="true" />
                {formatRelativeDate(task.due_date)}
              </span>
            ) : null}
            {task.recurrence_rule ? (
              <span className="inline-flex items-center gap-1 rounded-md border border-primary/20 bg-primary/10 px-2 py-1 text-xs text-primary" title={task.recurrence_rule}>
                <Repeat2 className="h-3 w-3" aria-hidden="true" />
                {recurrenceLabel(task.recurrence_rule)}
              </span>
            ) : null}
          </div>

          {task.subtask_count ? (
            <p className="text-xs text-muted-foreground">
              {task.completed_subtask_count} of {task.subtask_count} subtasks done
            </p>
          ) : null}

          {!completed ? (
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => onSnooze(task, snoozeText('tonight'))}>
                Tonight
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={() => onSnooze(task, snoozeText('tomorrow'))}>
                Tomorrow morning
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={() => onSnooze(task, snoozeText('next-week'))}>
                Next week
              </Button>
            </div>
          ) : null}

          {!completed ? (
            <form
              className="flex gap-2"
              onSubmit={(event) => {
                event.preventDefault()
                if (!subtaskText.trim()) return
                onSubtask(task, subtaskText)
                setSubtaskText('')
              }}
            >
              <Input
                value={subtaskText}
                onChange={(event) => setSubtaskText(event.target.value)}
                placeholder="Add subtask"
                aria-label={`Add subtask to ${task.content}`}
                className="h-9"
              />
              <Button type="submit" variant="outline" size="sm" aria-label={`Save subtask for ${task.content}`}>
                <Plus className="h-4 w-4" aria-hidden="true" />
              </Button>
            </form>
          ) : null}
        </div>

        <div className="flex shrink-0 flex-col gap-1">
          {openWithSeed && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-8 w-8 text-primary hover:text-primary hover:bg-primary/5 rounded-full"
              onClick={() => openWithSeed({
                ref: { module: 'tasks', id: task.id, title: task.content, raw: task },
                prompt: `About task "${task.content}": `
              })}
              aria-label={`Ask about ${task.content}`}
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          )}
          <Button type="button" variant="ghost" size="icon" className="h-8 w-8" onClick={() => onMove(index, -1)} disabled={!canReorder || index === 0} aria-label={`Move ${task.content} up`}>
            <ChevronUp className="h-4 w-4" aria-hidden="true" />
          </Button>
          <Button type="button" variant="ghost" size="icon" className="h-8 w-8" onClick={() => onMove(index, 1)} disabled={!canReorder || index === count - 1} aria-label={`Move ${task.content} down`}>
            <ChevronDown className="h-4 w-4" aria-hidden="true" />
          </Button>
          <Button type="button" variant="ghost" size="icon" className="h-8 w-8 text-destructive hover:text-destructive" onClick={() => onDelete(task)} aria-label={`Delete ${task.content}`}>
            <Trash2 className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      </div>
    </ListRow>
  )
}

export default function Tasks() {
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const inputRef = useRef(null)
  const searchRef = useRef(null)
  const [view, setView] = useState('today')
  const [content, setContent] = useState('')
  const [dueDate, setDueDate] = useState('')
  const [repeat, setRepeat] = useState('')
  const [search, setSearch] = useState('')
  const [showHelp, setShowHelp] = useState(false)
  const [draggingId, setDraggingId] = useState(null)
  const [selectedIndex, setSelectedIndex] = useState(0)
  const [editingTaskId, setEditingTaskId] = useState(null)

  const taskQueryKey = useMemo(() => queryKeys.tasks({ view, search }), [search, view])
  const canReorder = view === 'today' || view === 'upcoming'
  const tasksQuery = useQuery({
    queryKey: taskQueryKey,
    queryFn: () => fetchTasks({ view, search }),
    placeholderData: keepPreviousData,
  })
  const tasks = useMemo(() => tasksQuery.data || [], [tasksQuery.data])
  const selectedTask = tasks[selectedIndex] || tasks[0] || null
  const weekDays = useMemo(() => buildWeekRibbon(tasks), [tasks])
  const todayIndex = (new Date().getDay() + 6) % 7
  const backlogCount = tasks.filter((task) => !task.is_completed).length
  const overdueCount = tasks.filter((task) => dueState(task) === 'overdue').length

  useEffect(() => {
    if (tasksQuery.error) toast.error("Couldn't load tasks", tasksQuery.error.message)
  }, [tasksQuery.error, toast])

  useEffect(() => {
    setSelectedIndex((current) => Math.min(current, Math.max(tasks.length - 1, 0)))
  }, [tasks.length])

  const createTaskMutation = useMutation({
    mutationFn: (payload) => apiJsonRequest('/api/tasks', { method: 'POST', body: payload }, 'Failed to create task'),
    onMutate: async (payload) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.tasksRoot })
      const snapshot = snapshotTaskQueries(queryClient)
      const optimisticId = `pending-${Date.now()}`
      const optimistic = {
        id: optimisticId,
        content: payload.content,
        due_date: payload.due_date,
        recurrence_rule: payload.recurrence_rule,
        is_completed: 0,
        subtask_count: 0,
        completed_subtask_count: 0,
      }
      queryClient.setQueryData(taskQueryKey, (current = []) => [optimistic, ...current])
      return { snapshot, optimisticId }
    },
    onSuccess: (created, _payload, context) => {
      if (!created || !context?.optimisticId) return
      updateTaskQueries(queryClient, (current) => current.map((task) => (sameTaskId(task.id, context.optimisticId) ? created : task)))
    },
    onError: (error, _payload, context) => {
      rollbackTaskQueries(queryClient, context?.snapshot)
      toast.error("Task wasn't created", error.message)
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.tasksRoot })
    },
  })

  const completeTaskMutation = useMutation({
    mutationFn: ({ task, completed }) => apiJsonRequest(`/api/tasks/${task.id}/complete`, { method: 'PATCH', body: { completed } }, 'Failed to update task'),
    onMutate: async ({ task, completed }) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.tasksRoot })
      const snapshot = snapshotTaskQueries(queryClient)
      updateTaskQueries(queryClient, (current) => current.map((item) => (sameTaskId(item.id, task.id) ? { ...item, is_completed: completed ? 1 : 0 } : item)))
      return { snapshot }
    },
    onSuccess: (updated) => {
      if (!updated) return
      updateTaskQueries(queryClient, (current) => current.map((task) => (sameTaskId(task.id, updated.id) ? updated : task)))
    },
    onError: (error, { completed }, context) => {
      rollbackTaskQueries(queryClient, context?.snapshot)
      toast.error(completed ? "Task wasn't completed" : "Task wasn't reopened", error.message)
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.tasksRoot })
    },
  })

  const updateTaskMutation = useMutation({
    mutationFn: ({ taskId, payload }) => apiJsonRequest(`/api/tasks/${taskId}`, { method: 'PATCH', body: payload }, 'Failed to update task'),
    onMutate: async ({ taskId, payload }) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.tasksRoot })
      const snapshot = snapshotTaskQueries(queryClient)
      updateTaskQueries(queryClient, (current) => current.map((item) => (
        sameTaskId(item.id, taskId)
          ? { ...item, ...payload, due_date: payload.due_date || null, recurrence_rule: payload.recurrence_rule || null }
          : item
      )))
      return { snapshot }
    },
    onSuccess: (updated) => {
      toast.success('Task updated')
      if (!updated) return
      updateTaskQueries(queryClient, (current) => current.map((task) => (sameTaskId(task.id, updated.id) ? updated : task)))
    },
    onError: (error, _payload, context) => {
      rollbackTaskQueries(queryClient, context?.snapshot)
      toast.error("Task wasn't updated", error.message)
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.tasksRoot })
    },
  })

  const deleteTaskMutation = useMutation({
    mutationFn: (task) => apiRequest(`/api/tasks/${task.id}`, { method: 'DELETE' }, 'Failed to delete task'),
    onMutate: async (task) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.tasksRoot })
      const snapshot = snapshotTaskQueries(queryClient)
      updateTaskQueries(queryClient, (current) => current.filter((item) => !sameTaskId(item.id, task.id)))
      return { snapshot }
    },
    onSuccess: () => {
      toast.success('Task deleted')
    },
    onError: (error, _task, context) => {
      rollbackTaskQueries(queryClient, context?.snapshot)
      toast.error("Task wasn't deleted", error.message)
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.tasksRoot })
    },
  })

  const snoozeTaskMutation = useMutation({
    mutationFn: ({ task, until }) => apiJsonRequest(`/api/tasks/${task.id}/snooze`, { method: 'PATCH', body: { until } }, 'Failed to snooze task'),
    onMutate: async ({ task, until, sourceView }) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.tasksRoot })
      const snapshot = snapshotTaskQueries(queryClient)
      updateTaskQueries(queryClient, (current, queryKey) => {
        const cachedView = queryKey[1]?.view
        if (cachedView === sourceView) return current.filter((item) => !sameTaskId(item.id, task.id))
        return current.map((item) => (sameTaskId(item.id, task.id) ? { ...item, due_date: until } : item))
      })
      return { snapshot }
    },
    onSuccess: (updated) => {
      toast.success('Task snoozed')
      if (!updated) return
      updateTaskQueries(queryClient, (current) => current.map((task) => (sameTaskId(task.id, updated.id) ? updated : task)))
    },
    onError: (error, _payload, context) => {
      rollbackTaskQueries(queryClient, context?.snapshot)
      toast.error("Task wasn't snoozed", error.message)
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.tasksRoot })
    },
  })

  const createSubtaskMutation = useMutation({
    mutationFn: ({ task, text }) => apiJsonRequest('/api/tasks', {
      method: 'POST',
      body: {
        content: text.trim(),
        parent_task_id: task.id,
        type: 'general',
      },
    }, 'Failed to add subtask'),
    onMutate: async ({ task }) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.tasksRoot })
      const snapshot = snapshotTaskQueries(queryClient)
      updateTaskQueries(queryClient, (current) => current.map((item) => (
        sameTaskId(item.id, task.id)
          ? { ...item, subtask_count: Number(item.subtask_count || 0) + 1 }
          : item
      )))
      return { snapshot }
    },
    onError: (error, _payload, context) => {
      rollbackTaskQueries(queryClient, context?.snapshot)
      toast.error("Subtask wasn't added", error.message)
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.tasksRoot })
    },
  })

  const reorderTaskMutation = useMutation({
    mutationFn: ({ orderedTasks, sourceView }) => apiJsonRequest('/api/tasks/order', {
      method: 'PATCH',
      body: {
        view: sourceView,
        ids: orderedTasks.filter((task) => typeof task.id === 'number').map((task) => task.id),
      },
    }, 'Failed to reorder tasks'),
    onMutate: async ({ orderedTasks }) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.tasksRoot })
      const snapshot = snapshotTaskQueries(queryClient)
      queryClient.setQueryData(taskQueryKey, orderedTasks)
      return { snapshot }
    },
    onError: (error, _payload, context) => {
      rollbackTaskQueries(queryClient, context?.snapshot)
      toast.error("Tasks weren't reordered", error.message)
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.tasksRoot })
    },
  })

  const submitTask = (event) => {
    event.preventDefault()
    const trimmed = content.trim()
    if (!trimmed) return

    const payload = {
      content: trimmed,
      due_date: dueDate || null,
      recurrence_rule: repeat || null,
      type: 'general',
    }

    if (editingTaskId) {
      updateTaskMutation.mutate({ taskId: editingTaskId, payload })
    } else {
      createTaskMutation.mutate(payload)
    }

    setContent('')
    setDueDate('')
    setRepeat('')
    setEditingTaskId(null)
  }

  const completeTask = useCallback((task, completed) => {
    completeTaskMutation.mutate({ task, completed })
  }, [completeTaskMutation])

  const deleteTask = useCallback((task) => {
    deleteTaskMutation.mutate(task)
  }, [deleteTaskMutation])

  const snoozeTask = useCallback((task, until) => {
    snoozeTaskMutation.mutate({ task, until, sourceView: view })
  }, [snoozeTaskMutation, view])

  const createSubtask = useCallback((task, text) => {
    createSubtaskMutation.mutate({ task, text })
  }, [createSubtaskMutation])

  const reorderTasks = useCallback((orderedTasks) => {
    if (!canReorder) return
    reorderTaskMutation.mutate({ orderedTasks, sourceView: view })
  }, [canReorder, reorderTaskMutation, view])

  const moveTask = useCallback((index, delta) => {
    const nextIndex = index + delta
    if (!canReorder || nextIndex < 0 || nextIndex >= tasks.length) return
    const next = [...tasks]
    const [item] = next.splice(index, 1)
    next.splice(nextIndex, 0, item)
    reorderTasks(next)
  }, [canReorder, reorderTasks, tasks])

  const dropTask = useCallback((sourceId, targetId) => {
    if (!canReorder || !sourceId || sameTaskId(sourceId, targetId)) return
    const sourceIndex = tasks.findIndex((task) => sameTaskId(task.id, sourceId))
    const targetIndex = tasks.findIndex((task) => sameTaskId(task.id, targetId))
    if (sourceIndex < 0 || targetIndex < 0) return
    const next = [...tasks]
    const [item] = next.splice(sourceIndex, 1)
    next.splice(targetIndex, 0, item)
    reorderTasks(next)
  }, [canReorder, reorderTasks, tasks])

  useEffect(() => {
    const handler = (event) => {
      if (isInteractiveTarget(event.target)) return
      const key = event.key.toLowerCase()

      if (key === 'j') {
        event.preventDefault()
        setSelectedIndex((current) => Math.min(current + 1, Math.max(tasks.length - 1, 0)))
      }
      if (key === 'k') {
        event.preventDefault()
        setSelectedIndex((current) => Math.max(current - 1, 0))
      }
      if (key === 'x' && selectedTask) {
        event.preventDefault()
        completeTask(selectedTask, !selectedTask.is_completed)
      }
      if (key === 'e' && selectedTask) {
        event.preventDefault()
        setEditingTaskId(selectedTask.id)
        setContent(selectedTask.content || '')
        setDueDate(selectedTask.due_date || '')
        setRepeat(selectedTask.recurrence_rule || '')
        inputRef.current?.focus()
      }
      if (key === 'd' && selectedTask) {
        event.preventDefault()
        deleteTask(selectedTask)
      }
      if (key === 'n') {
        event.preventDefault()
        setEditingTaskId(null)
        setContent('')
        setDueDate('')
        setRepeat('')
        inputRef.current?.focus()
      }
      if (key === '/') {
        event.preventDefault()
        setView('all')
        window.requestAnimationFrame(() => searchRef.current?.focus())
      }
      if (event.key === '1') setView('today')
      if (event.key === '2') setView('upcoming')
      if (event.key === '3') setView('done')
      if (event.key === '4') setView('all')
      if (event.key === '?') setShowHelp((current) => !current)
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [completeTask, deleteTask, selectedTask, tasks.length])

  const emptyTitle = useMemo(() => {
    if (view === 'today') return 'Today queue'
    if (view === 'upcoming') return 'Nothing scheduled ahead.'
    if (view === 'done') return 'No recent completed tasks.'
    return 'No tasks found.'
  }, [view])

  return (
    <div className="space-y-5">
      <Masthead
        module="tasks"
        kicker="Execution"
        title="Tasks"
        artifact={(
          <div className="w-full min-w-64 space-y-3 rounded-md border border-border bg-surface-muted/70 p-3 md:w-80">
            <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
              <span className="font-data uppercase">Week load</span>
              <span>{backlogCount} open{overdueCount ? ` · ${overdueCount} overdue` : ''}</span>
            </div>
            <WeekRibbon days={weekDays} todayIndex={todayIndex} />
          </div>
        )}
      >
        Daily rows, due pressure, subtasks, snooze, and repeat rules stay close together.
      </Masthead>

      <Surface className="flex flex-wrap items-center justify-between gap-3 p-3">
        <SegmentedControl items={VIEWS} value={view} onChange={setView} />
        <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
          <KbdChip>J</KbdChip><span>next</span>
          <KbdChip>K</KbdChip><span>previous</span>
          <KbdChip>X</KbdChip><span>done</span>
          <KbdChip>E</KbdChip><span>edit</span>
          <KbdChip>D</KbdChip><span>delete</span>
        </div>
      </Surface>

      <Surface as="form" onSubmit={submitTask} className="space-y-3 p-4">
        <Toolbar
          left={(
            <Textarea
              ref={inputRef}
              value={content}
              onChange={(event) => setContent(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey) {
                  event.preventDefault()
                  event.currentTarget.form?.requestSubmit()
                }
              }}
              placeholder={'Add a task - e.g. "pay rent on the 1st"'}
              aria-label="Task"
              className="min-h-11 resize-none"
            />
          )}
          center={(
            <>
              <Input value={dueDate} onChange={(event) => setDueDate(event.target.value)} placeholder="Due date or phrase" aria-label="Due date or phrase" />
              <Select value={repeat} onChange={(event) => setRepeat(event.target.value)} aria-label="Repeat">
                {REPEAT_OPTIONS.map((option) => <option key={option.value || 'none'} value={option.value}>{option.label}</option>)}
              </Select>
            </>
          )}
          right={(
            <Button type="submit" disabled={!content.trim()}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              {editingTaskId ? 'Save' : 'Add'}
            </Button>
          )}
        />
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <Clock3 className="h-3.5 w-3.5" aria-hidden="true" />
          {dueDate ? <span>Due {duePreview(dueDate)}</span> : <span>No date yet</span>}
          {repeat ? <span>· {recurrenceLabel(repeat)}</span> : null}
          <button type="button" className="underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" onClick={() => setShowHelp((current) => !current)}>
            Shortcuts
          </button>
          {editingTaskId ? (
            <button
              type="button"
              className="underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              onClick={() => {
                setEditingTaskId(null)
                setContent('')
                setDueDate('')
                setRepeat('')
              }}
            >
              Cancel edit
            </button>
          ) : null}
        </div>
      </Surface>

      {showHelp ? (
        <Surface className="grid gap-2 p-4 text-sm text-muted-foreground sm:grid-cols-2 lg:grid-cols-4">
          <span><strong className="text-foreground">N</strong> new task</span>
          <span><strong className="text-foreground">J/K</strong> move selection</span>
          <span><strong className="text-foreground">X</strong> complete selection</span>
          <span><strong className="text-foreground">E/D</strong> edit or delete</span>
          <span><strong className="text-foreground">/</strong> search all</span>
          <span><strong className="text-foreground">1/2/3/4</strong> switch views</span>
          <span><strong className="text-foreground">Enter</strong> save</span>
          <span><strong className="text-foreground">Alt+Up/Down</strong> reorder</span>
        </Surface>
      ) : null}

      {view === 'all' ? (
        <Surface className="p-3">
          <div className="relative max-w-md">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input ref={searchRef} value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Find older tasks" aria-label="Find older tasks" className="pl-10" />
          </div>
        </Surface>
      ) : null}

      {tasksQuery.isPending ? (
        <div className="space-y-3" aria-label="Loading tasks">
          {Array.from({ length: 5 }).map((_, index) => (
            <Surface key={index} className="p-4">
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="mt-3 h-3 w-1/3" />
            </Surface>
          ))}
        </div>
      ) : tasks.length ? (
        <div className="space-y-3" role="list" aria-label={`${VIEWS.find((item) => item.id === view)?.label || 'Tasks'} tasks`}>
          {tasks.map((task, index) => (
            <TaskRow
              key={task.id}
              task={task}
              index={index}
              count={tasks.length}
              canReorder={canReorder}
              selected={index === selectedIndex}
              isDragging={sameTaskId(draggingId, task.id)}
              onComplete={completeTask}
              onDelete={deleteTask}
              onSnooze={snoozeTask}
              onSubtask={createSubtask}
              onMove={moveTask}
              onDragStart={setDraggingId}
              onDragEnd={() => setDraggingId(null)}
              onDropTask={dropTask}
            />
          ))}
        </div>
      ) : (
        <Surface className="space-y-4 p-5">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div>
              <h2 className="text-sm font-semibold text-foreground">{emptyTitle}</h2>
              <p className="mt-1 text-sm text-muted-foreground">No rows in this view. The week ribbon and backlog stay visible above.</p>
            </div>
            <Button type="button" variant="outline" onClick={() => inputRef.current?.focus()}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              New task
            </Button>
          </div>
          <div className="grid gap-2" aria-label="Empty task rows">
            {Array.from({ length: 3 }).map((_, index) => (
              <div key={index} className="h-11 rounded-md border border-dashed border-border bg-surface-muted/60" />
            ))}
          </div>
        </Surface>
      )}
    </div>
  )
}
