import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Loader2, AlertTriangle } from 'lucide-react'
import { useDashboardData } from '@/hooks/useDashboardData'
import { useToast } from '@/components/ui/use-toast'
import { apiJsonRequest, apiRequest } from '@/lib/api'
import { formatDateTime } from '@/lib/formatters'
import { sanitizeRichHtml } from '@/lib/sanitize'

// Dashboard components
import { GridOverlay } from '@/components/dashboard/GridOverlay'
import { ScanLine } from '@/components/dashboard/ScanLine'
import { CommandSurface } from '@/components/dashboard/CommandSurface'
import { CaptureStrip } from '@/components/dashboard/CaptureStrip'
import { SignalsPanel } from '@/components/dashboard/SignalsPanel'
import { TriageQueue } from '@/components/dashboard/TriageQueue'
import { NotesTimeline } from '@/components/dashboard/NotesTimeline'
import { FocusList } from './home/FocusList'
import { AskDeskDialog, UniversalCaptureDialog } from './home/QuickActions'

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
            <FocusList prioritySections={prioritySections} onCompleteTask={handleCompleteTask} />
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
