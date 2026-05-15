import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Loader2, Plus, ChevronDown, CheckCircle2, Terminal, AlertTriangle } from 'lucide-react'
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion'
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
import { SegmentedControl } from '@/components/app/SegmentedControl'
import { useDashboardData } from '@/hooks/useDashboardData'
import { useToast } from '@/components/ui/use-toast'
import { apiJsonRequest, apiRequest } from '@/lib/api'
import {
  formatDateTime,
  formatRelativeDate,
} from '@/lib/formatters'
import { sanitizeRichHtml } from '@/lib/sanitize'

// Dashboard components
import { GridOverlay } from '@/components/dashboard/GridOverlay'
import { ScanLine } from '@/components/dashboard/ScanLine'
import { CommandSurface } from '@/components/dashboard/CommandSurface'
import { CaptureStrip } from '@/components/dashboard/CaptureStrip'
import { SignalsPanel } from '@/components/dashboard/SignalsPanel'
import { TriageQueue } from '@/components/dashboard/TriageQueue'
import { NotesTimeline } from '@/components/dashboard/NotesTimeline'

// ── Constants & helpers ────────────────────────────────────────

const MotionDiv = motion.div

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

// ── Backlog section (Later / Done) ─────────────────────────────

function BacklogItem({ task, onComplete }) {
  return (
    <div className="flex items-start gap-3 py-3 border-b border-border/10 last:border-0 hover:bg-muted/5 transition-colors px-2">
      <button
        type="button"
        onClick={() => onComplete(task.id)}
        className="mt-0.5 flex shrink-0 h-4 w-4 items-center justify-center border border-primary/30 bg-primary/5 text-primary/40 transition-colors hover:border-primary hover:bg-primary/20 hover:text-primary focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary"
        aria-label={`Complete "${task.content}"`}
      >
        <CheckCircle2 className="h-3 w-3 opacity-0 hover:opacity-100 transition-opacity" aria-hidden="true" />
      </button>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium tracking-tight text-foreground/90">{task.content}</p>
        <p className="font-data mt-0.5 text-[9px] uppercase tracking-widest text-muted-foreground/70">
          {task.type === 'focus' ? 'Focus' : task.type === 'reminder' ? 'Reminder' : 'Task'}
          {task.due_date ? ` // ${formatRelativeDate(task.due_date)}` : ''}
        </p>
      </div>
    </div>
  )
}

function BacklogSection({ title, items, emptyLabel, onComplete }) {
  return (
    <div className="border border-border/20 bg-background/50 p-4 relative overflow-hidden group">
      <div className="absolute top-0 left-0 w-1.5 h-1.5 border-t border-l border-primary/30"></div>
      <div className="flex items-center gap-2 pb-3 border-b border-border/10 mb-2">
        <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-muted-foreground group-hover:text-primary/80 transition-colors">
          {title}
        </p>
        <span className="font-data bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground border border-border/30">{items.length}</span>
      </div>
      {items.length > 0 ? (
        <div className="flex flex-col">
          {items.map((task) => (
            <BacklogItem key={task.id} task={task} onComplete={onComplete} />
          ))}
        </div>
      ) : (
        <p className="py-4 text-xs font-data tracking-widest uppercase text-muted-foreground/50">{emptyLabel}</p>
      )}
    </div>
  )
}

// ── UniversalCaptureDialog (preserved) ─────────────────────────

function UniversalCaptureDialog({
  open,
  onOpenChange,
  initialContent,
  initialType,
  onSave,
  isSaving,
}) {
  const [captureType, setCaptureType] = useState(initialType || 'note')
  const [title, setTitle] = useState('')
  const [content, setContent] = useState(initialContent || '')
  const [dueDate, setDueDate] = useState('')

  useEffect(() => {
    if (!open) return

    setCaptureType(initialType || 'note')
    setTitle('')
    setContent(initialContent || '')
    setDueDate('')
  }, [open, initialContent, initialType])

  const resetForm = () => {
    setCaptureType('note')
    setTitle('')
    setContent('')
    setDueDate('')
  }

  const handleOpenChange = (nextOpen) => {
    if (!nextOpen) {
      resetForm()
    } else {
      if (initialContent) setContent(initialContent)
      if (initialType) setCaptureType(initialType)
    }
    onOpenChange(nextOpen)
  }

  const showTitle = captureType === 'note' || captureType === 'journal'
  const showDueDate = captureType === 'reminder' || captureType === 'task'

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="w-[calc(100vw-1rem)] max-w-2xl overflow-x-hidden border-primary/20 bg-background/95 p-4 backdrop-blur-xl shadow-[0_0_50px_hsl(var(--accent-cyan)/0.1)] sm:p-6">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-primary font-data uppercase tracking-widest text-lg">
            <Terminal className="w-5 h-5" /> Universal Capture
          </DialogTitle>
          <DialogDescription className="font-sans text-xs uppercase tracking-wide opacity-70">
            Execute direct input sequence
          </DialogDescription>
        </DialogHeader>

        <div className="min-w-0 space-y-5 py-4 border-y border-border/20 my-2">
          <SegmentedControl
            items={CAPTURE_TYPES}
            value={captureType}
            onChange={setCaptureType}
            className="grid w-full grid-cols-2 overflow-visible bg-muted/30 border border-border/20 p-1 sm:grid-cols-5 [&_[role=tab]]:min-w-0 [&_[role=tab]]:px-2 [&_[role=tab]]:text-xs sm:[&_[role=tab]]:min-w-0"
          />

          {showTitle ? (
            <div className="space-y-2">
              <Input
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder={captureType === 'journal' ? 'JOURNAL_TITLE' : 'NOTE_TITLE'}
                className="bg-transparent border-primary/20 focus-visible:border-primary font-data tracking-wide rounded-none"
              />
            </div>
          ) : null}

          <div className="space-y-2">
            <Textarea
              value={content}
              onChange={(event) => setContent(event.target.value)}
              placeholder="ENTER DATA BLOCK..."
              className="min-h-[180px] bg-primary/[0.02] border-primary/20 focus-visible:border-primary font-serif resize-none rounded-none"
            />
          </div>

          {showDueDate ? (
            <div className="space-y-2">
              <Input
                type="date"
                value={dueDate}
                onChange={(event) => setDueDate(event.target.value)}
                onInput={(event) => setDueDate(event.currentTarget.value)}
                className="bg-transparent border-primary/20 focus-visible:border-primary font-data rounded-none w-fit"
              />
            </div>
          ) : null}
        </div>

        <DialogFooter className="gap-2 sm:gap-2">
          <Button type="button" variant="outline" onClick={() => handleOpenChange(false)} className="rounded-none border-border/40 hover:bg-muted/20 text-xs font-bold uppercase tracking-widest">
            Abort
          </Button>
          <Button
            type="button"
            disabled={isSaving || !content.trim()}
            className="rounded-none border border-primary/50 bg-primary/10 text-primary hover:bg-primary hover:text-primary-foreground text-xs font-bold uppercase tracking-widest shadow-[0_0_15px_hsl(var(--accent-cyan)/0.2)]"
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
            {isSaving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> : <Plus className="mr-2 h-4 w-4" aria-hidden="true" />}
            Execute Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// ── AskDeskDialog (preserved) ──────────────────────────────────

function AskDeskDialog({ open, onOpenChange, onAsk, isAsking, answer, question, setQuestion }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="border-primary/20 bg-background/95 backdrop-blur-xl shadow-[0_0_50px_hsl(var(--accent-cyan)/0.1)]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-primary font-data uppercase tracking-widest text-lg">
            <Terminal className="w-5 h-5" /> Ask System
          </DialogTitle>
          <DialogDescription className="font-sans text-xs uppercase tracking-wide opacity-70">
            Query personal intelligence console
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4 border-y border-border/20 my-2">
          <Textarea
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            placeholder="INPUT QUERY PARAMETERS..."
            className="min-h-[120px] bg-primary/[0.02] border-primary/20 focus-visible:border-primary font-data rounded-none resize-none"
          />

          {answer ? (
            <div className="rounded-none border-l-2 border-l-primary border-y border-y-border/10 border-r border-r-border/10 bg-primary/[0.03] px-4 py-4 relative">
              <div className="absolute top-0 left-0 w-2 h-2 border-t border-l border-primary/50"></div>
              <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-primary/70 mb-3 flex items-center gap-2">
                <span className="w-1.5 h-1.5 bg-primary rounded-full animate-pulse"></span>
                System Response
              </p>
              <p className="whitespace-pre-wrap text-sm font-serif leading-relaxed text-foreground/90">{answer}</p>
            </div>
          ) : null}
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} className="rounded-none border-border/40 hover:bg-muted/20 text-xs font-bold uppercase tracking-widest">
            Close
          </Button>
          <Button 
            type="button" 
            disabled={isAsking || !question.trim()} 
            onClick={onAsk}
            className="rounded-none border border-primary/50 bg-primary/10 text-primary hover:bg-primary hover:text-primary-foreground text-xs font-bold uppercase tracking-widest shadow-[0_0_15px_hsl(var(--accent-cyan)/0.2)]"
          >
            {isAsking ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> : null}
            Process Query
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// ── Home Page ──────────────────────────────────────────────────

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

  const [currentTime, setCurrentTime] = useState(() => new Date())
  const [captureOpen, setCaptureOpen] = useState(false)
  const [captureSeed, setCaptureSeed] = useState('')
  const [captureSeedType, setCaptureSeedType] = useState('note')
  const [captureDraft, setCaptureDraft] = useState('')
  const [isSavingCapture, setIsSavingCapture] = useState(false)
  const [askOpen, setAskOpen] = useState(false)
  const [askQuestion, setAskQuestion] = useState('')
  const [askAnswer, setAskAnswer] = useState('')
  const [isAsking, setIsAsking] = useState(false)
  const [busyIngestionId, setBusyIngestionId] = useState(null)
  const [showBacklog, setShowBacklog] = useState(false)

  const prefersReducedMotion = useReducedMotion()

  useEffect(() => {
    const intervalId = window.setInterval(() => {
      setCurrentTime(new Date())
    }, 1000)
    return () => window.clearInterval(intervalId)
  }, [])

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
          body: { question: askQuestion },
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

  const handleOpenCapture = (text, type) => {
    setCaptureSeed(text || '')
    setCaptureSeedType(type || 'note')
    setCaptureOpen(true)
  }

  // ── Loading state ────────────────────────

  if (isLoading) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4">
        <Loader2 className="h-10 w-10 animate-spin text-primary opacity-80" />
        <p className="font-data text-xs uppercase tracking-widest text-primary/70 animate-pulse">Initializing System...</p>
      </div>
    )
  }

  // ── Render ───────────────────────────────

  const backlogCount = prioritySections.later.length + prioritySections.done.length

  return (
    <div className="relative min-h-screen bg-background text-foreground pb-24 selection:bg-primary/30 selection:text-primary">
      {/* Ambient visual layers */}
      <GridOverlay />
      <ScanLine />

      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 flex flex-col gap-8 md:gap-12 relative z-10">
        {/* ── COMMAND SURFACE (first viewport hero) ───── */}
        <CommandSurface
          currentTime={currentTime}
          context={context}
          prioritySections={prioritySections}
          signals={signals}
          onCompleteTask={handleCompleteTask}
          onCapture={() => handleOpenCapture(captureDraft, 'note')}
          onAskDesk={() => setAskOpen(true)}
          onRefresh={() => refresh()}
          onReview={() => navigate('/review')}
        />

        {/* ── ERROR ALERT ───── */}
        {error ? (
          <div className="relative overflow-hidden rounded-none border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive shadow-[0_0_15px_hsl(var(--destructive)/0.2)]">
            <div className="absolute top-0 left-0 w-full h-1 bg-destructive/40"></div>
            <div className="flex items-center gap-2 font-data uppercase tracking-widest text-[11px] font-bold mb-1">
              <AlertTriangle className="h-3.5 w-3.5" /> SYSTEM ERROR
            </div>
            Telemetry connection unstable. Some data signals may be inaccurate.
          </div>
        ) : null}

        {/* ── CAPTURE STRIP ───── */}
        <div className="w-full">
          <CaptureStrip
            onOpenCapture={handleOpenCapture}
            draft={captureDraft}
            setDraft={setCaptureDraft}
          />
        </div>

        {/* ── SMART SIGNALS ───── */}
        <section aria-label="Telemetry Signals" className="w-full mt-4">
          <SignalsPanel signals={signals} />
        </section>

        {/* ── LOWER DASHBOARD GRID (Triage + Notes + Backlog) ───── */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 mt-4 items-start">
          
          {/* Left Column: Triage & Notes */}
          <div className="lg:col-span-7 flex flex-col gap-12">
            {/* TRIAGE QUEUE */}
            <TriageQueue
              inbox={inbox}
              onConfirm={handleConfirmIngestion}
              busyId={busyIngestionId}
              onNavigateInbox={() => navigate('/inbox')}
            />

            {/* NOTES TIMELINE */}
            <NotesTimeline
              notes={recentNotes}
              dailyNote={dailyNote}
              onNavigateNotes={() => navigate('/notes')}
            />
          </div>

          {/* Right Column: Backlog */}
          <div className="lg:col-span-5">
            {backlogCount > 0 ? (
              <section aria-label="Task backlog" className="sticky top-8 border-t border-border/20 pt-4 lg:border-none lg:pt-0">
                <button
                  type="button"
                  onClick={() => setShowBacklog((v) => !v)}
                  className="flex w-full items-center justify-between text-left group pb-4 border-b border-border/20 hover:border-primary/40 transition-colors"
                >
                  <div className="flex items-center gap-3">
                    <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-muted-foreground group-hover:text-primary transition-colors">
                      Backlog Archive
                    </p>
                    <span className="bg-muted px-1.5 py-0.5 font-data text-[10px] text-muted-foreground border border-border/30 group-hover:border-primary/30 group-hover:text-primary transition-colors">{backlogCount}</span>
                  </div>
                  <ChevronDown
                    className={`h-4 w-4 text-muted-foreground transition-transform group-hover:text-primary ${
                      showBacklog ? 'rotate-180' : ''
                    }`}
                    aria-hidden="true"
                  />
                </button>

                <AnimatePresence>
                  {showBacklog ? (
                    <MotionDiv
                      initial={prefersReducedMotion ? false : { height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.3, ease: [0.25, 0.46, 0.45, 0.94] }}
                      className="overflow-hidden"
                    >
                      <div className="grid gap-6 pt-6">
                        <BacklogSection
                          title="Later Tasks"
                          items={prioritySections.later}
                          emptyLabel="Zero deferred tasks."
                          onComplete={handleCompleteTask}
                        />
                        <BacklogSection
                          title="Completed Operations"
                          items={prioritySections.done}
                          emptyLabel="Zero completed tasks logged."
                          onComplete={handleCompleteTask}
                        />
                      </div>
                    </MotionDiv>
                  ) : null}
                </AnimatePresence>
              </section>
            ) : null}
          </div>
        </div>

      </div>

      {/* ── Dialogs ───── */}
      <UniversalCaptureDialog
        open={captureOpen}
        onOpenChange={setCaptureOpen}
        initialContent={captureSeed}
        initialType={captureSeedType}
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
