import { useEffect, useState } from 'react'
import { Loader2, Plus, Terminal } from 'lucide-react'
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

const CAPTURE_TYPES = [
  { id: 'note', label: 'Note' },
  { id: 'journal', label: 'Journal' },
  { id: 'reminder', label: 'Reminder' },
  { id: 'focus', label: 'Focus' },
  { id: 'task', label: 'Task' },
]

export function UniversalCaptureDialog({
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
            <Input
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder={captureType === 'journal' ? 'JOURNAL_TITLE' : 'NOTE_TITLE'}
              className="bg-transparent border-primary/20 focus-visible:border-primary font-data tracking-wide rounded-none"
            />
          ) : null}

          <Textarea
            value={content}
            onChange={(event) => setContent(event.target.value)}
            placeholder="ENTER DATA BLOCK..."
            className="min-h-[180px] bg-primary/[0.02] border-primary/20 focus-visible:border-primary font-serif resize-none rounded-none"
          />

          {showDueDate ? (
            <Input
              type="date"
              value={dueDate}
              onChange={(event) => setDueDate(event.target.value)}
              onInput={(event) => setDueDate(event.currentTarget.value)}
              className="bg-transparent border-primary/20 focus-visible:border-primary font-data rounded-none w-fit"
            />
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
              const success = await onSave({ captureType, title, content, dueDate })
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

export function AskDeskDialog({ open, onOpenChange, onAsk, isAsking, answer, question, setQuestion }) {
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
