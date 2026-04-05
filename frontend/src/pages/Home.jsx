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
import { StatStrip } from '@/components/app/StatStrip'
import {
  formatDateTime,
  formatLongDate,
  formatNumber,
  formatTime,
} from '@/lib/formatters'
import { useDashboardData } from '@/hooks/useDashboardData'
import { useToast } from '@/components/ui/use-toast'
import { apiFetch } from '@/lib/api'

function TaskRow({ item, onComplete }) {
  const isOverdue =
    item.due_date && new Date(item.due_date) < new Date() && !item.is_completed

  return (
    <div className="flex items-start gap-3 px-1 py-3 transition-colors hover:bg-muted/20">
      <button
        type="button"
        onClick={() => onComplete(item.id)}
        className={`mt-0.5 shrink-0 rounded-full p-0.5 transition-colors ${isOverdue ? 'text-destructive hover:text-destructive/80' : 'text-primary hover:text-primary/80'}`}
        aria-label={`Mark "${item.content}" complete`}
      >
        <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
      </button>
      <div className="min-w-0 flex-1">
        <p className={`text-sm font-medium leading-snug text-foreground ${isOverdue ? 'text-destructive' : ''}`}>
          {item.content}
        </p>
        {item.due_date ? (
          <p className={`mt-0.5 text-xs ${isOverdue ? 'font-medium text-destructive/80' : 'text-muted-foreground'}`}>
            Due {formatDateTime(item.due_date)}
          </p>
        ) : null}
      </div>
    </div>
  )
}

function TaskGroup({ title, items, emptyLabel, actionLabel, onCreate, onComplete }) {
  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-4 border-b border-border/60 pb-2">
        <div className="flex items-baseline gap-2">
          <h2 className="text-sm font-semibold uppercase tracking-[0.12em] text-muted-foreground">{title}</h2>
          <span className="text-xs text-muted-foreground">{items.length}</span>
        </div>
        <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={onCreate}>
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          {actionLabel}
        </Button>
      </div>

      {items.length ? (
        <div className="divide-y divide-border/50">
          {items.map((item) => (
            <TaskRow key={item.id} item={item} onComplete={onComplete} />
          ))}
        </div>
      ) : (
        <div className="rounded-lg border border-dashed border-border/60 px-4 py-5 text-center">
          <p className="text-sm text-muted-foreground">{emptyLabel}</p>
        </div>
      )}
    </section>
  )
}

export default function Home() {
  const [currentTime, setCurrentTime] = useState(new Date())
  const [quickTitle, setQuickTitle] = useState('')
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
      toast.success(taskType === 'reminder' ? 'Reminder created' : 'Focus item created')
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
      const title = quickTitle.trim() || `Quick note · ${formatDateTime(new Date())}`
      const response = await apiFetch('/api/notes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, content: quickThought }),
      })
      if (!response.ok) throw new Error('Unable to save note')

      setQuickTitle('')
      setQuickThought('')
      toast.success('Note saved')
    } catch (noteError) {
      toast.error('Note save failed', noteError.message)
    } finally {
      setIsSavingNote(false)
    }
  }

  const summaryItems = [
    {
      label: formatLongDate(currentTime),
      value: formatTime(currentTime),
      sub: weather.temp !== '—' ? `${weather.temp} · ${weather.condition}` : undefined,
    },
    { label: 'Reminders', value: formatNumber(reminders.length), sub: 'open' },
    { label: 'Focus', value: formatNumber(focusItems.length), sub: 'active' },
    { label: 'Movement', value: `${vitality.goalPercent}%`, sub: `${formatNumber(vitality.steps)} steps` },
  ]

  return (
    <div className="space-y-6">
      {/* Hero */}
      <section className="space-y-4">
        <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
          <div className="min-w-0 space-y-1">
            <h1 className="font-display text-3xl font-semibold tracking-tight text-foreground md:text-4xl">
              Today
            </h1>
            <p className="text-sm text-muted-foreground">
              {focusItems[0]?.content
                ? `Focus: ${focusItems[0].content}`
                : 'Your reminders, focus items, and quick capture in one place.'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button size="sm" onClick={() => openTaskDialog('focus')}>
              <Target className="h-3.5 w-3.5" aria-hidden="true" />
              Focus
            </Button>
            <Button variant="outline" size="sm" onClick={() => openTaskDialog('reminder')}>
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Reminder
            </Button>
            <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => refresh()} disabled={isLoading} aria-label="Refresh">
              <RefreshCcw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} aria-hidden="true" />
            </Button>
          </div>
        </div>

        <StatStrip items={summaryItems} />
      </section>

      {error ? (
        <div className="rounded-lg border-l-2 border-destructive bg-destructive/5 px-4 py-2.5 text-sm text-destructive">
          Some dashboard data could not be loaded. Live values may be stale.
        </div>
      ) : null}

      {/* Main grid: tasks + capture */}
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.7fr)_minmax(300px,0.8fr)]">
        <div className="space-y-6">
          <div className="grid gap-6 lg:grid-cols-2">
            <TaskGroup
              title="Reminders"
              items={reminders}
              emptyLabel="All clear — no open reminders."
              actionLabel="Add"
              onCreate={() => openTaskDialog('reminder')}
              onComplete={handleCompleteTask}
            />
            <TaskGroup
              title="Focus"
              items={focusItems}
              emptyLabel="No focus items set for today."
              actionLabel="Add"
              onCreate={() => openTaskDialog('focus')}
              onComplete={handleCompleteTask}
            />
          </div>
        </div>

        <aside className="space-y-3 xl:border-l xl:border-border/60 xl:pl-6">
          <p className="text-xs font-medium uppercase tracking-[0.12em] text-muted-foreground">
            Quick Capture
          </p>
          <Input
            name="quick_title"
            value={quickTitle}
            onChange={(event) => setQuickTitle(event.target.value)}
            placeholder="Title (optional)"
            className="text-sm"
          />
          <Textarea
            name="quick_thought"
            value={quickThought}
            onChange={(event) => setQuickThought(event.target.value)}
            placeholder="Drop a note, decision, or thought…"
            className="min-h-[160px] resize-none border-border bg-background text-sm"
          />
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground">Saved to Notes.</p>
            <Button
              size="sm"
              onClick={handleSaveQuickThought}
              disabled={isSavingNote || !quickThought.trim()}
            >
              {isSavingNote ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <NotebookPen className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              Save
            </Button>
          </div>
        </aside>
      </div>

      {/* Quote — compact footer */}
      {quote.text ? (
        <footer className="border-t border-border/60 pt-4">
          <blockquote className="text-center text-sm italic text-muted-foreground">
            "{quote.text}"
            <span className="ml-1 not-italic">— {quote.author}</span>
          </blockquote>
        </footer>
      ) : null}

      {/* Task dialog */}
      <Dialog open={isTaskDialogOpen} onOpenChange={setIsTaskDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {taskType === 'reminder' ? 'New Reminder' : 'New Focus Item'}
            </DialogTitle>
            <DialogDescription>
              A short line that stays easy to scan.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateTask} className="space-y-4">
            <Input
              id="task-content"
              name="task_content"
              value={newTaskContent}
              onChange={(event) => setNewTaskContent(event.target.value)}
              placeholder={taskType === 'reminder' ? 'Pay electricity bill' : 'Finish finance review'}
              autoFocus
            />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setIsTaskDialogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={isSubmittingTask || !newTaskContent.trim()}>
                {isSubmittingTask ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Circle className="h-4 w-4" aria-hidden="true" />}
                Create
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
