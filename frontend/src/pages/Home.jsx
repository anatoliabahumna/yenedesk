import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  AlertTriangle,
  CheckCircle2,
  Inbox,
  NotebookPen,
  Plus,
  Target,
} from 'lucide-react'
import { useDashboardData } from '@/hooks/useDashboardData'
import { useToast } from '@/components/ui/use-toast'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { ListRow } from '@/components/ui/list-row'
import { Skeleton } from '@/components/ui/skeleton'
import { apiJsonRequest, apiRequest } from '@/lib/api'
import { StatStrip } from '@/components/app/StatStrip'
import {
  formatCurrency,
  formatDateTime,
  formatNumber,
  formatRelativeDate,
} from '@/lib/formatters'
import { sanitizeRichHtml } from '@/lib/sanitize'
import { UniversalCaptureDialog } from './home/QuickActions'
import { TodayBand } from './home/TodayBand'

// ── Home Page ──────────────────────────────────────────────────

function buildNoteTitle(kind, title, content) {
  const trimmedTitle = String(title || '').trim()
  if (trimmedTitle) return trimmedTitle

  const firstLine = String(content || '')
    .trim()
    .split(/\n+/)[0]
    .replace(/\s+/g, ' ')
    .slice(0, 80)

  if (firstLine) return firstLine
  return kind === 'journal' ? 'Journal entry' : `Quick note · ${formatDateTime(new Date())}`
}

function LoadingShell() {
  return (
    <div className="min-h-screen bg-background px-4 py-8 text-foreground sm:px-6 lg:px-8">
      <div className="mx-auto flex max-w-7xl flex-col gap-6">
        <Card>
          <Card.Body className="p-6">
            <Skeleton className="h-4 w-32" />
            <Skeleton className="mt-4 h-9 w-64 max-w-full" />
            <Skeleton className="mt-3 h-4 w-80 max-w-full" />
          </Card.Body>
        </Card>
        <Card>
          <Card.Body className="grid gap-4 px-5 py-4 md:grid-cols-4">
          {Array.from({ length: 4 }).map((_, index) => (
            <div key={index} className="space-y-2">
              <Skeleton className="h-3 w-20" />
              <Skeleton className="h-6 w-16" />
              <Skeleton className="h-3 w-24" />
            </div>
          ))}
          </Card.Body>
        </Card>
        <div className="grid gap-4 lg:grid-cols-3">
          {Array.from({ length: 3 }).map((_, index) => (
            <Card key={index} className="min-h-56">
              <Card.Header>
                <Skeleton className="h-4 w-28" />
              </Card.Header>
              <Card.Body className="space-y-3">
                <Skeleton className="h-12" />
                <Skeleton className="h-12" />
                <Skeleton className="h-12" />
              </Card.Body>
            </Card>
          ))}
        </div>
      </div>
    </div>
  )
}

function PriorityCard({ icon, title, count, action, children }) {
  const CardIcon = icon

  return (
    <Card aria-label={title}>
      <Card.Header className="flex-row items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-muted text-muted-foreground">
            <CardIcon className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-sm font-semibold tracking-tight text-foreground">{title}</h2>
            <p className="text-xs text-muted-foreground">{formatNumber(count)} open</p>
          </div>
        </div>
        {action}
      </Card.Header>
      <Card.Body className="space-y-2">{children}</Card.Body>
    </Card>
  )
}

function TaskRows({ tasks, onComplete }) {
  if (tasks.length === 0) {
    return <p className="py-6 text-sm text-muted-foreground">No priority tasks for today.</p>
  }

  return (
    <div className="space-y-2">
      {tasks.slice(0, 3).map((task) => (
        <ListRow
          key={task.id}
          leading={(
            <button
              type="button"
              onClick={() => onComplete(task.id)}
              className="flex h-5 w-5 items-center justify-center rounded-full border border-border text-muted-foreground transition-colors hover:border-primary hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              aria-label={`Complete "${task.content}"`}
            >
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
          title={task.content}
          subtitle={task.type === 'focus' ? 'Focus' : task.type === 'reminder' ? 'Reminder' : 'Task'}
          meta={task.due_date ? formatRelativeDate(task.due_date) : undefined}
        />
      ))}
    </div>
  )
}

function InboxRows({ items, onNavigateInbox }) {
  if (items.length === 0) {
    return <p className="py-6 text-sm text-muted-foreground">Inbox is clear. New captures will appear here.</p>
  }

  return (
    <div className="space-y-2">
      {items.slice(0, 3).map((item) => (
        <ListRow
          key={item.id}
          onClick={onNavigateInbox}
          title={item.raw_text || item.text || item.content || 'Pending capture'}
          subtitle={`${item.source || 'Inbox'} · waiting for review`}
        />
      ))}
    </div>
  )
}

function NoteRows({ notes, dailyNote, onNavigateNotes }) {
  const noteItems = dailyNote ? [dailyNote, ...notes.filter((note) => note.id !== dailyNote.id)] : notes

  if (noteItems.length === 0) {
    return <p className="py-6 text-sm text-muted-foreground">No notes yet. Capture one from anywhere with Command-K.</p>
  }

  return (
    <div className="space-y-2">
      {noteItems.slice(0, 3).map((note) => (
        <ListRow
          key={note.id}
          onClick={onNavigateNotes}
          title={note.title || 'Untitled note'}
          subtitle={note.kind === 'journal' ? 'Journal' : 'Note'}
          meta={note.created_at ? formatRelativeDate(note.created_at) : undefined}
        />
      ))}
    </div>
  )
}

export default function Home() {
  const navigate = useNavigate()
  const { toast } = useToast()
  const {
    summary,
    isLoading,
    error,
    refresh,
  } = useDashboardData()
  const context = summary.context
  const prioritySections = summary.prioritySections
  const recentNotes = summary.recentNotes
  const dailyNote = summary.dailyNote
  const inbox = summary.inbox
  const signals = summary.signals

  const [currentDate] = useState(() => new Date())
  const [captureOpen, setCaptureOpen] = useState(false)
  const [captureSeed, setCaptureSeed] = useState('')
  const [captureSeedType, setCaptureSeedType] = useState('note')
  const [isSavingCapture, setIsSavingCapture] = useState(false)

  // ── Handlers ─────────────────────────────

  const handleCompleteTask = async (taskId) => {
    try {
      await apiRequest(`/api/tasks/${taskId}/toggle`, { method: 'PUT' }, 'Failed to update task')
      toast.success('Task updated')
      await refresh()
    } catch (taskError) {
      toast.error('Task update failed', taskError.message)
    }
  }

  const handleSaveCapture = async ({ captureType, title, content, dueDate }) => {
    try {
      setIsSavingCapture(true)

      if (captureType === 'note' || captureType === 'journal') {
        await apiJsonRequest(
          '/api/notes',
          {
            method: 'POST',
            body: {
              title: buildNoteTitle(captureType, title, content),
              content: sanitizeRichHtml(content),
              kind: captureType,
            },
          },
          'Failed to save note',
        )
      } else {
        const taskType =
          captureType === 'reminder'
            ? 'reminder'
            : captureType === 'focus'
              ? 'focus'
              : 'general'

        await apiJsonRequest(
          '/api/tasks',
          {
            method: 'POST',
            body: {
              content: content.trim(),
              type: taskType,
              due_date: dueDate || null,
            },
          },
          'Failed to save task',
        )
      }

      setCaptureSeed('')
      toast.success('Capture saved')
      await refresh()
      return true
    } catch (captureError) {
      toast.error('Capture failed', captureError.message)
      return false
    } finally {
      setIsSavingCapture(false)
    }
  }

  const handleOpenCapture = (text, type) => {
    setCaptureSeed(text || '')
    setCaptureSeedType(type || 'note')
    setCaptureOpen(true)
  }

  const statItems = [
    {
      label: 'Inbox',
      value: formatNumber(signals.inboxPending),
      sub: 'pending review',
    },
    {
      label: 'Spend',
      value: formatCurrency(signals.spendThisWeek),
      sub: `${formatNumber(signals.expenseCount)} this week`,
    },
    {
      label: 'Workouts',
      value: formatNumber(signals.workoutCount),
      sub: `${formatNumber(signals.workoutMinutes)} min`,
    },
    {
      label: 'Meals',
      value: formatNumber(signals.plannedMeals),
      sub: 'planned',
    },
  ]

  const weatherLine = context.weather.temp && context.weather.temp !== '—'
    ? `${context.weather.temp} · ${context.weather.condition}`
    : 'Weather unavailable'

  // ── Loading state ────────────────────────

  if (isLoading) {
    return <LoadingShell />
  }

  // ── Render ───────────────────────────────

  return (
    <div className="relative min-h-screen bg-background pb-24 text-foreground">
      <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-8 sm:px-6 lg:px-8">
        <TodayBand
          date={currentDate}
          weatherLine={weatherLine}
          quoteText={context.quote.text}
          onRefresh={() => refresh()}
          onReview={() => navigate('/review')}
        />

        {error ? (
          <div className="rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
            <div className="mb-1 flex items-center gap-2 font-medium">
              <AlertTriangle className="h-4 w-4" aria-hidden="true" /> Dashboard data issue
            </div>
            Couldn't load your dashboard. Showing the last good copy.
          </div>
        ) : null}

        <StatStrip items={statItems} />

        <div className="grid gap-4 lg:grid-cols-3">
          <PriorityCard
            icon={Target}
            title="Today"
            count={prioritySections.now.length}
            action={null}
          >
            <TaskRows tasks={prioritySections.now} onComplete={handleCompleteTask} />
          </PriorityCard>

          <PriorityCard
            icon={Inbox}
            title="Inbox"
            count={inbox.pending.length}
            action={(
              <Button type="button" variant="ghost" size="sm" onClick={() => navigate('/inbox')}>
                Open
              </Button>
            )}
          >
            <InboxRows items={inbox.pending} onNavigateInbox={() => navigate('/inbox')} />
          </PriorityCard>

          <PriorityCard
            icon={NotebookPen}
            title="Notes"
            count={recentNotes.length}
            action={(
              <Button type="button" variant="ghost" size="sm" onClick={() => navigate('/notes')}>
                Open
              </Button>
            )}
          >
            <NoteRows notes={recentNotes} dailyNote={dailyNote} onNavigateNotes={() => navigate('/notes')} />
          </PriorityCard>
        </div>
      </div>

      <Button
        type="button"
        size="icon"
        className="fixed bottom-6 right-6 z-20 h-14 w-14 rounded-full shadow-lg"
        onClick={() => handleOpenCapture('', 'note')}
        aria-label="Add"
      >
        <Plus className="h-6 w-6" aria-hidden="true" />
      </Button>

      <UniversalCaptureDialog
        open={captureOpen}
        onOpenChange={setCaptureOpen}
        initialContent={captureSeed}
        initialType={captureSeedType}
        onSave={handleSaveCapture}
        isSaving={isSavingCapture}
      />
    </div>
  )
}
