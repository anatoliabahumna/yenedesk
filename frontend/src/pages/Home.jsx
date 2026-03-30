import { useEffect, useState } from 'react'
import {
  CheckCircle2,
  Circle,
  CloudSun,
  Loader2,
  NotebookPen,
  Plus,
  RefreshCcw,
  Target,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import {
  formatDateTime,
  formatLongDate,
  formatNumber,
  formatTime,
} from '@/lib/formatters'
import { useDashboardData } from '@/hooks/useDashboardData'
import { useToast } from '@/components/ui/use-toast'
import { apiFetch } from '@/lib/api'

function SummaryMetric({ label, value, note }) {
  return (
    <div className="space-y-1 border-l border-border/70 pl-4 first:border-l-0 first:pl-0">
      <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">
        {label}
      </p>
      <div className="flex items-end gap-2">
        <p className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
          {value}
        </p>
        {note ? <p className="pb-1 text-sm text-muted-foreground">{note}</p> : null}
      </div>
    </div>
  )
}

function formatTaskMeta(item) {
  if (item.due_date) return `Due ${formatDateTime(item.due_date)}`
  if (item.created_at) return `Added ${formatDateTime(item.created_at)}`
  return null
}

function TaskRow({ item, onComplete }) {
  const meta = formatTaskMeta(item)

  return (
    <div className="flex items-start gap-4 px-1 py-4 transition-colors hover:bg-muted/20">
      <span
        className="mt-2 h-2.5 w-2.5 rounded-full bg-primary/50"
        aria-hidden="true"
      />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium leading-6 text-foreground">{item.content}</p>
        {meta ? <p className="text-xs text-muted-foreground">{meta}</p> : null}
      </div>
      <Button
        variant="ghost"
        size="icon"
        onClick={() => onComplete(item.id)}
        aria-label={`Mark ${item.content} complete`}
        className="shrink-0 self-center text-primary"
      >
        <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
      </Button>
    </div>
  )
}

function TaskGroup({ title, items, emptyLabel, actionLabel, onCreate, onComplete }) {
  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between gap-4 border-b border-border/70 pb-3">
        <div className="flex items-baseline gap-3">
          <h2 className="text-lg font-semibold text-foreground">{title}</h2>
          <p className="text-xs font-medium uppercase tracking-[0.16em] text-muted-foreground">
            {formatNumber(items.length)}
          </p>
        </div>
        <Button variant="ghost" size="sm" onClick={onCreate}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          {actionLabel}
        </Button>
      </div>

      <div className="divide-y divide-border/70 border-y border-border/70">
        {items.length ? (
          items.map((item) => (
            <TaskRow key={item.id} item={item} onComplete={onComplete} />
          ))
        ) : (
          <div className="px-1 py-6 text-sm text-muted-foreground">{emptyLabel}</div>
        )}
      </div>
    </section>
  )
}

export default function Home() {
  const [currentTime, setCurrentTime] = useState(new Date())
  const [quickThought, setQuickThought] = useState('')
  const [isSavingNote, setIsSavingNote] = useState(false)
  const [isTaskDialogOpen, setIsTaskDialogOpen] = useState(false)
  const [taskType, setTaskType] = useState('reminder')
  const [newTaskContent, setNewTaskContent] = useState('')
  const [isSubmittingTask, setIsSubmittingTask] = useState(false)
  const { toast } = useToast()
  const { reminders, focusItems, vitality, weather, quote, isLoading, error, refresh } =
    useDashboardData()

  useEffect(() => {
    const timer = window.setInterval(() => setCurrentTime(new Date()), 60000)
    return () => window.clearInterval(timer)
  }, [])

  const openTaskDialog = (type) => {
    setTaskType(type)
    setNewTaskContent('')
    setIsTaskDialogOpen(true)
  }

  const handleCompleteTask = async (id) => {
    try {
      const response = await apiFetch(`/api/tasks/${id}/toggle`, { method: 'PUT' })
      if (!response.ok) throw new Error('Unable to update task')

      await refresh()
    } catch (taskError) {
      toast.error('Task update failed', taskError.message)
    }
  }

  const handleCreateTask = async (event) => {
    event.preventDefault()

    if (!newTaskContent.trim()) return

    setIsSubmittingTask(true)

    try {
      const response = await apiFetch('/api/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content: newTaskContent,
          type: taskType,
          due_date: null,
        }),
      })

      if (!response.ok) throw new Error('Unable to create task')

      setIsTaskDialogOpen(false)
      setNewTaskContent('')
      toast.success(
        taskType === 'reminder' ? 'Reminder created' : 'Focus item created',
      )
      await refresh()
    } catch (taskError) {
      toast.error('Task creation failed', taskError.message)
    } finally {
      setIsSubmittingTask(false)
    }
  }

  const handleSaveQuickThought = async () => {
    if (!quickThought.trim()) return

    setIsSavingNote(true)

    try {
      const response = await apiFetch('/api/notes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: `Quick Thought · ${formatDateTime(new Date())}`,
          content: quickThought,
        }),
      })

      if (!response.ok) throw new Error('Unable to save note')

      setQuickThought('')
      toast.success('Quick note saved')
    } catch (noteError) {
      toast.error('Note save failed', noteError.message)
    } finally {
      setIsSavingNote(false)
    }
  }

  return (
    <div className="space-y-8">
      <section className="space-y-5 border-b border-border/70 pb-6">
        <div className="flex flex-col gap-6 xl:flex-row xl:items-end xl:justify-between">
          <div className="max-w-2xl space-y-3">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">
              Yene Desk
            </p>
            <div className="space-y-2">
              <h1 className="font-display text-4xl font-semibold tracking-tight text-foreground md:text-5xl">
                Today
              </h1>
              <p className="text-sm leading-6 text-muted-foreground md:text-base">
                {focusItems[0]?.content
                  ? `Main focus: ${focusItems[0].content}`
                  : 'Keep the next reminder, focus item, and note within reach.'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <Button onClick={() => openTaskDialog('focus')} className="flex-1 sm:flex-none">
              <Target className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">New Focus</span>
              <span className="sm:hidden">Focus</span>
            </Button>
            <Button variant="outline" onClick={() => openTaskDialog('reminder')} className="flex-1 sm:flex-none">
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">New Reminder</span>
              <span className="sm:hidden">Reminder</span>
            </Button>
            <Button variant="ghost" size="icon" onClick={() => refresh()} disabled={isLoading} aria-label="Refresh">
              <RefreshCcw className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        </div>

        <div className="grid gap-6 border-y border-border py-6 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">
              {formatLongDate(currentTime)}
            </p>
            <div className="flex items-end gap-2">
              <p className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
                {formatTime(currentTime)}
              </p>
              <div className="flex items-center gap-1.5 pb-1 text-sm text-muted-foreground">
                <CloudSun className="h-4 w-4 text-primary" aria-hidden="true" />
                {weather.temp}
                {isLoading && <Loader2 className="ml-1 h-3 w-3 animate-spin" />}
              </div>
            </div>
          </div>

          <SummaryMetric
            label="Reminders"
            value={formatNumber(reminders.length)}
            note="open"
          />
          <SummaryMetric
            label="Focus"
            value={formatNumber(focusItems.length)}
            note="active"
          />
          <SummaryMetric
            label="Movement"
            value={`${vitality.goalPercent}%`}
            note={`${formatNumber(vitality.steps)} steps`}
          />
        </div>

        <figure className="mx-auto max-w-3xl space-y-3 pt-1 text-center">
          <p className="text-xs font-semibold text-muted-foreground">
            Quote of the day
          </p>
          <blockquote className="font-display text-xl font-semibold leading-tight text-foreground md:text-2xl">
            “{quote.text}”
          </blockquote>
          <figcaption className="text-sm text-muted-foreground">
            <span>{quote.author}</span>
            {quote.source ? <span>{` · `}</span> : null}
            {quote.sourceUrl ? (
              <a
                href={quote.sourceUrl}
                target="_blank"
                rel="noreferrer"
                className="underline decoration-border underline-offset-4 transition-colors hover:text-foreground"
              >
                {quote.source}
              </a>
            ) : (
              <span>{quote.source}</span>
            )}
          </figcaption>
        </figure>
      </section>

      {error ? (
        <div className="border-l-2 border-destructive pl-4 text-sm text-destructive">
          Some dashboard data could not be loaded. The workspace remains
          functional, but a few live values may be stale.
        </div>
      ) : null}

      <div className="grid gap-8 xl:grid-cols-[minmax(0,1.7fr)_minmax(320px,0.9fr)]">
        <section className="space-y-8">
          <div className="grid gap-8 lg:grid-cols-2">
            <TaskGroup
              title="Reminders"
              items={reminders}
              emptyLabel="No reminders open."
              actionLabel="Add Reminder"
              onCreate={() => openTaskDialog('reminder')}
              onComplete={handleCompleteTask}
            />
            <TaskGroup
              title="Focus"
              items={focusItems}
              emptyLabel="No focus items active."
              actionLabel="Add Focus"
              onCreate={() => openTaskDialog('focus')}
              onComplete={handleCompleteTask}
            />
          </div>
        </section>

        <aside className="space-y-4 xl:border-l xl:border-border xl:pl-8">
          <section className="space-y-4">
            <div className="space-y-1">
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                Capture
              </p>
              <h2 className="text-lg font-semibold text-foreground">Notes Inbox</h2>
            </div>

            <Textarea
              name="quick_thought"
              value={quickThought}
              onChange={(event) => setQuickThought(event.target.value)}
              placeholder="Drop a note, decision, or loose thought."
              className="min-h-[300px] resize-none border-border bg-background"
            />

            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-sm text-muted-foreground">
                Saved to Notes with a timestamp.
              </p>
              <Button
                onClick={handleSaveQuickThought}
                disabled={isSavingNote || !quickThought.trim()}
              >
                {isSavingNote ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <NotebookPen className="h-4 w-4" aria-hidden="true" />
                )}
                Save Note
              </Button>
            </div>
          </section>
        </aside>
      </div>

      <Dialog open={isTaskDialogOpen} onOpenChange={setIsTaskDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {taskType === 'reminder' ? 'New Reminder' : 'New Focus Item'}
            </DialogTitle>
            <DialogDescription>
              Add a short line that stays easy to scan from the dashboard.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateTask} className="space-y-4">
            <Input
              id="task-content"
              name="task_content"
              value={newTaskContent}
              onChange={(event) => setNewTaskContent(event.target.value)}
              placeholder={
                taskType === 'reminder'
                  ? 'Pay electricity bill'
                  : 'Finish finance review'
              }
              autoFocus
            />
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsTaskDialogOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={isSubmittingTask || !newTaskContent.trim()}
              >
                {isSubmittingTask ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Circle className="h-4 w-4" aria-hidden="true" />
                )}
                Create
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
