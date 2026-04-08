import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  ArrowRight,
  CheckCircle2,
  CloudSun,
  Loader2,
  MessageSquareText,
  NotebookPen,
  Plus,
  Quote,
  RefreshCcw,
  Sparkles,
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
import { PageHeader } from '@/components/app/PageHeader'
import { SectionCard } from '@/components/app/SectionCard'
import { StatStrip } from '@/components/app/StatStrip'
import { SegmentedControl } from '@/components/app/SegmentedControl'
import { useDashboardData } from '@/hooks/useDashboardData'
import { useToast } from '@/components/ui/use-toast'
import { apiJsonRequest, apiRequest } from '@/lib/api'
import {
  formatCurrency,
  formatDateTime,
  formatLongDate,
  formatNumber,
  formatRelativeDate,
  formatTime,
} from '@/lib/formatters'
import { sanitizeRichHtml, stripRichText } from '@/lib/sanitize'

const CAPTURE_TYPES = [
  { id: 'note', label: 'Note' },
  { id: 'journal', label: 'Journal' },
  { id: 'reminder', label: 'Reminder' },
  { id: 'focus', label: 'Focus' },
  { id: 'task', label: 'Task' },
]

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

function TaskItem({ task, onComplete }) {
  return (
    <div className="flex items-start gap-3 rounded-xl border border-border/60 bg-background/70 px-4 py-3">
      <button
        type="button"
        onClick={() => onComplete(task.id)}
        className="mt-0.5 rounded-full p-0.5 text-primary transition-colors hover:text-primary/80"
        aria-label={`Mark "${task.content}" complete`}
      >
        <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
      </button>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-foreground">{task.content}</p>
        <p className="mt-1 text-xs text-muted-foreground">
          {task.type === 'focus' ? 'Focus item' : task.type === 'reminder' ? 'Reminder' : 'Task'}
          {task.due_date ? ` · ${formatRelativeDate(task.due_date)}` : ''}
        </p>
      </div>
    </div>
  )
}

function PrioritySection({ title, items, emptyLabel, onComplete }) {
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">{title}</p>
        <span className="text-xs text-muted-foreground">{items.length}</span>
      </div>
      {items.length ? (
        <div className="space-y-3">
          {items.map((task) => (
            <TaskItem key={task.id} task={task} onComplete={onComplete} />
          ))}
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-border/60 px-4 py-5 text-sm text-muted-foreground">
          {emptyLabel}
        </div>
      )}
    </div>
  )
}

function RecentNoteCard({ note }) {
  const preview = stripRichText(note.content || '').trim()

  return (
    <article className="rounded-2xl border border-border/60 bg-background/80 px-4 py-4">
      <div className="flex items-center justify-between gap-3">
        <h3 className="truncate text-sm font-semibold text-foreground">{note.title}</h3>
        <span className="text-[11px] uppercase tracking-[0.12em] text-muted-foreground">
          {note.kind === 'journal' ? 'Journal' : 'Note'}
        </span>
      </div>
      <p className="mt-1 text-xs text-muted-foreground">{formatDateTime(note.updated_at || note.created_at)}</p>
      <p className="mt-3 line-clamp-3 text-sm text-muted-foreground">
        {preview || 'No preview available.'}
      </p>
    </article>
  )
}

function UniversalCaptureDialog({
  open,
  onOpenChange,
  initialContent,
  onSave,
  isSaving,
}) {
  const [captureType, setCaptureType] = useState('note')
  const [title, setTitle] = useState('')
  const [content, setContent] = useState(initialContent || '')
  const [dueDate, setDueDate] = useState('')

  const resetForm = () => {
    setCaptureType('note')
    setTitle('')
    setContent('')
    setDueDate('')
  }

  const handleOpenChange = (nextOpen) => {
    if (!nextOpen) {
      resetForm()
    } else if (initialContent) {
      setContent(initialContent)
    }
    onOpenChange(nextOpen)
  }

  const showTitle = captureType === 'note' || captureType === 'journal'
  const showDueDate = captureType === 'reminder' || captureType === 'task'

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Universal Capture</DialogTitle>
          <DialogDescription>
            Capture a note, journal entry, reminder, or task without switching screens.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <SegmentedControl items={CAPTURE_TYPES} value={captureType} onChange={setCaptureType} className="w-full" />

          {showTitle ? (
            <div className="space-y-2">
              <Input
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder={captureType === 'journal' ? 'Journal title' : 'Note title'}
              />
            </div>
          ) : null}

          <div className="space-y-2">
            <Textarea
              value={content}
              onChange={(event) => setContent(event.target.value)}
              placeholder="Capture the thought, reminder, or task here…"
              className="min-h-[180px]"
            />
          </div>

          {showDueDate ? (
            <div className="space-y-2">
              <Input
                type="date"
                value={dueDate}
                onChange={(event) => setDueDate(event.target.value)}
              />
            </div>
          ) : null}
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => handleOpenChange(false)}>
            Cancel
          </Button>
          <Button
            type="button"
            disabled={isSaving || !content.trim()}
            onClick={async () => {
              const payload = {
                captureType,
                title,
                content,
                dueDate,
              }
              const success = await onSave(payload)
              if (success) {
                resetForm()
                onOpenChange(false)
              }
            }}
          >
            {isSaving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Plus className="h-4 w-4" aria-hidden="true" />}
            Save Capture
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function AskDeskDialog({ open, onOpenChange, onAsk, isAsking, answer, question, setQuestion }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Ask Your Desk</DialogTitle>
          <DialogDescription>
            Ask about reminders, notes, workouts, meals, or spending using your current workspace data.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <Textarea
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            placeholder="What did I spend this week?"
            className="min-h-[120px]"
          />

          {answer ? (
            <div className="rounded-2xl border border-border/60 bg-muted/30 px-4 py-4">
              <p className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">Answer</p>
              <p className="mt-2 whitespace-pre-wrap text-sm text-foreground">{answer}</p>
            </div>
          ) : null}
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Close
          </Button>
          <Button type="button" disabled={isAsking || !question.trim()} onClick={onAsk}>
            {isAsking ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Sparkles className="h-4 w-4" aria-hidden="true" />}
            Ask
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export default function Home() {
  const navigate = useNavigate()
  const { toast } = useToast()
  const {
    context,
    prioritySections,
    recentNotes,
    dailyNote,
    inbox,
    signals,
    isLoading,
    error,
    refresh,
  } = useDashboardData()
  const [currentTime, setCurrentTime] = useState(() => new Date())

  const [captureOpen, setCaptureOpen] = useState(false)
  const [captureSeed, setCaptureSeed] = useState('')
  const [captureDraft, setCaptureDraft] = useState('')
  const [isSavingCapture, setIsSavingCapture] = useState(false)
  const [askOpen, setAskOpen] = useState(false)
  const [askQuestion, setAskQuestion] = useState('')
  const [askAnswer, setAskAnswer] = useState('')
  const [isAsking, setIsAsking] = useState(false)
  const [busyIngestionId, setBusyIngestionId] = useState(null)

  useEffect(() => {
    const intervalId = window.setInterval(() => {
      setCurrentTime(new Date())
    }, 1000)

    return () => window.clearInterval(intervalId)
  }, [])

  const summaryItems = useMemo(
    () => [
      {
        label: 'Now',
        value: formatNumber(prioritySections.now.length),
        sub: 'priority items',
      },
      {
        label: 'Later',
        value: formatNumber(prioritySections.later.length),
        sub: 'remaining tasks',
      },
      {
        label: 'Inbox',
        value: formatNumber(signals.inboxPending),
        sub: 'pending captures',
      },
      {
        label: 'Spend',
        value: formatCurrency(signals.spendThisWeek),
        sub: `${formatNumber(signals.expenseCount)} expense logs`,
      },
    ],
    [prioritySections.later.length, prioritySections.now.length, signals.expenseCount, signals.inboxPending, signals.spendThisWeek],
  )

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

      setCaptureDraft('')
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

  const handleAskDesk = async () => {
    try {
      setIsAsking(true)
      setAskAnswer('')
      const data = await apiJsonRequest(
        '/api/dashboard/ask',
        {
          method: 'POST',
          body: {
            question: askQuestion,
          },
        },
        'Failed to ask your desk',
      )
      setAskAnswer(data.reply || 'No answer returned.')
    } catch (askError) {
      toast.error('Desk query failed', askError.message)
    } finally {
      setIsAsking(false)
    }
  }

  const handleConfirmIngestion = async (ingestionId) => {
    try {
      setBusyIngestionId(ingestionId)
      await apiJsonRequest(`/api/inbox/${ingestionId}/confirm`, { method: 'POST' }, 'Failed to confirm capture')
      toast.success('Capture applied')
      await refresh()
    } catch (ingestionError) {
      toast.error('Apply failed', ingestionError.message)
    } finally {
      setBusyIngestionId(null)
    }
  }

  if (isLoading) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Today"
        description={prioritySections.now[0]?.content ? `Main focus: ${prioritySections.now[0].content}` : 'Capture quickly, decide clearly, and keep the week moving.'}
        actions={
          <>
            <Button
              onClick={() => {
                setCaptureSeed(captureDraft)
                setCaptureOpen(true)
              }}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Universal Capture
            </Button>
            <Button variant="outline" onClick={() => setAskOpen(true)}>
              <MessageSquareText className="h-4 w-4" aria-hidden="true" />
              Ask Your Desk
            </Button>
            <Button variant="outline" onClick={() => navigate('/review')}>
              <NotebookPen className="h-4 w-4" aria-hidden="true" />
              Review Week
            </Button>
            <Button variant="ghost" size="icon" onClick={() => refresh()} aria-label="Refresh today">
              <RefreshCcw className="h-4 w-4" aria-hidden="true" />
            </Button>
          </>
        }
      />

      <StatStrip items={summaryItems} />

      <div className="grid gap-6 xl:grid-cols-[1.15fr_0.85fr]">
        <SectionCard
          title="Live Context"
          description="Local date and time alongside the current weather from your saved workspace location."
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-xl border border-border/60 bg-background/70 px-4 py-4">
              <p className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">Today</p>
              <p className="mt-2 text-lg font-semibold text-foreground">{formatLongDate(currentTime)}</p>
              <p className="mt-1 text-sm text-muted-foreground">{formatTime(currentTime)}</p>
            </div>
            <div className="rounded-xl border border-border/60 bg-background/70 px-4 py-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">Weather</p>
                  <p className="mt-2 text-lg font-semibold text-foreground">{context.weather.temp || '—'}</p>
                </div>
                <CloudSun className="h-5 w-5 text-primary" aria-hidden="true" />
              </div>
              <p className="mt-1 text-sm text-muted-foreground">{context.weather.condition || 'Unavailable'}</p>
              <p className="mt-1 text-xs text-muted-foreground">{context.weather.location || 'Location unavailable'}</p>
            </div>
          </div>
        </SectionCard>

        <SectionCard
          title="Quote of the Day"
          description="A live daily quote with a local fallback when the quote service is unavailable."
        >
          <div className="flex h-full flex-col justify-between gap-4 rounded-xl border border-border/60 bg-background/70 px-4 py-4">
            <div className="space-y-3">
              <Quote className="h-5 w-5 text-primary" aria-hidden="true" />
              <blockquote className="text-sm leading-7 text-foreground">
                {context.quote.text || 'Stay close to what matters, and let the noise wait.'}
              </blockquote>
            </div>
            <div className="space-y-1">
              <p className="text-sm font-semibold text-foreground">{context.quote.author || 'Yene Desk'}</p>
              {context.quote.sourceUrl ? (
                <a
                  href={context.quote.sourceUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="text-xs text-muted-foreground underline decoration-border underline-offset-4 transition-colors hover:text-foreground"
                >
                  {context.quote.source || 'Source'}
                </a>
              ) : (
                <p className="text-xs text-muted-foreground">{context.quote.source || 'Fallback'}</p>
              )}
            </div>
          </div>
        </SectionCard>
      </div>

      {error ? (
        <div className="rounded-xl border border-destructive/20 bg-destructive/5 px-4 py-3 text-sm text-destructive">
          Some Today data could not be loaded. Signals may be incomplete.
        </div>
      ) : null}

      <div className="grid gap-6 xl:grid-cols-[1.15fr_0.85fr]">
        <SectionCard
          title="Priority Stack"
          description="One task surface, split by what needs action now versus what can wait."
        >
          <div className="space-y-5">
            <PrioritySection
              title="Now"
              items={prioritySections.now}
              emptyLabel="Nothing urgent is competing for attention."
              onComplete={handleCompleteTask}
            />
            <PrioritySection
              title="Later"
              items={prioritySections.later}
              emptyLabel="No backlog items are waiting right now."
              onComplete={handleCompleteTask}
            />
            <PrioritySection
              title="Done"
              items={prioritySections.done}
              emptyLabel="Nothing in the recent set is marked done yet."
              onComplete={handleCompleteTask}
            />
          </div>
        </SectionCard>

        <div className="space-y-6">
          <SectionCard
            title="Daily Note"
            description="Jot the thought first, then route it through the shared capture flow."
          >
            <div className="space-y-4">
              <Textarea
                value={captureDraft}
                onChange={(event) => setCaptureDraft(event.target.value)}
                placeholder="Drop a note, decision, reminder, or next action…"
                className="min-h-[180px] resize-none"
              />
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-muted-foreground">This opens the same shared capture flow for notes, journals, reminders, and tasks.</p>
                <Button
                  onClick={() => {
                    setCaptureSeed(captureDraft)
                    setCaptureOpen(true)
                  }}
                  disabled={!captureDraft.trim()}
                >
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  Route Capture
                </Button>
              </div>

              <div className="rounded-xl border border-border/60 bg-muted/20 px-4 py-4">
                <p className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">Latest note</p>
                {dailyNote ? (
                  <>
                    <p className="mt-2 text-sm font-semibold text-foreground">{dailyNote.title}</p>
                    <p className="mt-1 text-xs text-muted-foreground">{formatDateTime(dailyNote.updated_at || dailyNote.created_at)}</p>
                    <p className="mt-3 line-clamp-3 text-sm text-muted-foreground">
                      {stripRichText(dailyNote.content || '').trim() || 'No preview available.'}
                    </p>
                  </>
                ) : (
                  <p className="mt-2 text-sm text-muted-foreground">No notes or journal entries are available yet.</p>
                )}
              </div>
            </div>
          </SectionCard>

          <SectionCard
            title="Inbox / Needs Triage"
            description="Pending captures waiting to be confirmed, edited, or cancelled."
            action={
              <Button variant="ghost" size="sm" onClick={() => navigate('/inbox')}>
                Open Inbox
              </Button>
            }
          >
            {inbox.pending.length ? (
              <div className="space-y-3">
                {inbox.pending.slice(0, 3).map((ingestion) => (
                  <div key={ingestion.id} className="rounded-xl border border-border/60 bg-background/70 px-4 py-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-foreground">{ingestion.raw_text}</p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {ingestion.provider} · {formatDateTime(ingestion.created_at)}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => navigate('/inbox')}
                        >
                          Review
                        </Button>
                        <Button
                          size="sm"
                          onClick={() => handleConfirmIngestion(ingestion.id)}
                          disabled={busyIngestionId === ingestion.id}
                        >
                          {busyIngestionId === ingestion.id ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
                          Confirm
                        </Button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">No pending captures are waiting for review.</p>
            )}
          </SectionCard>

          <SectionCard
            title="Signals"
            description="Supporting logs that help you review the week without taking over the product."
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-border/60 bg-background/70 px-4 py-4">
                <p className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">Spend This Week</p>
                <p className="mt-2 text-lg font-semibold text-foreground">{formatCurrency(signals.spendThisWeek)}</p>
                <p className="mt-1 text-sm text-muted-foreground">{formatNumber(signals.expenseCount)} expense logs</p>
              </div>
              <div className="rounded-xl border border-border/60 bg-background/70 px-4 py-4">
                <p className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">Workouts</p>
                <p className="mt-2 text-lg font-semibold text-foreground">{formatNumber(signals.workoutCount)}</p>
                <p className="mt-1 text-sm text-muted-foreground">{formatNumber(signals.workoutMinutes)} minutes this week</p>
              </div>
              <div className="rounded-xl border border-border/60 bg-background/70 px-4 py-4">
                <p className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">Meals Planned</p>
                <p className="mt-2 text-lg font-semibold text-foreground">{formatNumber(signals.plannedMeals)}</p>
                <p className="mt-1 text-sm text-muted-foreground">Upcoming seven days</p>
              </div>
              <div className="rounded-xl border border-border/60 bg-background/70 px-4 py-4">
                <p className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">Inbox Pending</p>
                <p className="mt-2 text-lg font-semibold text-foreground">{formatNumber(signals.inboxPending)}</p>
                <p className="mt-1 text-sm text-muted-foreground">Triaged from Telegram and capture flows</p>
              </div>
            </div>
          </SectionCard>
        </div>
      </div>

      <SectionCard
        title="Recent Notes / Journal"
        description="The latest captures worth returning to without digging through a separate app."
        action={
          <Button variant="ghost" size="sm" onClick={() => navigate('/notes')}>
            Open Notes
          </Button>
        }
      >
        {recentNotes.length ? (
          <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
            {recentNotes.map((note) => (
              <RecentNoteCard key={note.id} note={note} />
            ))}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">Nothing has been captured yet.</p>
        )}
      </SectionCard>

      <UniversalCaptureDialog
        open={captureOpen}
        onOpenChange={setCaptureOpen}
        initialContent={captureSeed}
        onSave={handleSaveCapture}
        isSaving={isSavingCapture}
      />

      <AskDeskDialog
        open={askOpen}
        onOpenChange={setAskOpen}
        onAsk={handleAskDesk}
        isAsking={isAsking}
        answer={askAnswer}
        question={askQuestion}
        setQuestion={setAskQuestion}
      />
    </div>
  )
}
