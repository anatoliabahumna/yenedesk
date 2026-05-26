import { useEffect, useState } from 'react'
import { Loader2, Plus } from 'lucide-react'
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
import { Label } from '@/components/ui/label'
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
      <DialogContent className="w-[calc(100vw-1rem)] max-w-2xl overflow-x-hidden border-primary/20 bg-background/95 p-4 backdrop-blur-xl sm:p-6">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-lg font-semibold text-foreground">
            <Plus className="h-5 w-5 text-primary" aria-hidden="true" /> Capture
          </DialogTitle>
          <DialogDescription>Add a task, note, reminder, or journal entry.</DialogDescription>
        </DialogHeader>

        <div className="min-w-0 space-y-5 py-4 border-y border-border/20 my-2">
          <SegmentedControl
            items={CAPTURE_TYPES}
            value={captureType}
            onChange={setCaptureType}
            label="Capture type"
            className="grid w-full grid-cols-2 overflow-visible bg-muted/30 border border-border/20 p-1 sm:grid-cols-5 [&_[data-segmented-item]]:min-w-0 [&_[data-segmented-item]]:px-2 [&_[data-segmented-item]]:text-xs sm:[&_[data-segmented-item]]:min-w-0"
          />

          {showTitle ? (
            <div className="space-y-2">
              <Label htmlFor="capture-title">Capture title</Label>
              <Input
                id="capture-title"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="Optional title"
                className="border-primary/20 bg-transparent focus-visible:border-primary"
              />
            </div>
          ) : null}

          <div className="space-y-2">
            <Label htmlFor="capture-details">Capture details</Label>
            <Textarea
              id="capture-details"
              value={content}
              onChange={(event) => setContent(event.target.value)}
              placeholder={showTitle ? 'Write the note…' : 'Add details…'}
              className="min-h-[180px] resize-none border-primary/20 bg-primary/[0.02] focus-visible:border-primary"
            />
          </div>

          {showDueDate ? (
            <div className="space-y-2">
              <Label htmlFor="capture-due-date">Capture due date</Label>
              <Input
                id="capture-due-date"
                type="date"
                value={dueDate}
                onChange={(event) => setDueDate(event.target.value)}
                onInput={(event) => setDueDate(event.currentTarget.value)}
                className="w-fit border-primary/20 bg-transparent font-data focus-visible:border-primary"
              />
            </div>
          ) : null}
        </div>

        <DialogFooter className="gap-2 sm:gap-2">
          <Button type="button" variant="outline" onClick={() => handleOpenChange(false)}>
            Cancel
          </Button>
          <Button
            type="button"
            disabled={isSaving || !content.trim()}
            className="border border-primary/50 bg-primary/10 text-primary hover:bg-primary hover:text-primary-foreground"
            onClick={async () => {
              const success = await onSave({ captureType, title, content, dueDate })
              if (success) {
                resetForm()
                onOpenChange(false)
              }
            }}
          >
            {isSaving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> : <Plus className="mr-2 h-4 w-4" aria-hidden="true" />}
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
