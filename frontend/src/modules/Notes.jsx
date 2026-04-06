import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Edit,
  Loader2,
  Maximize2,
  Minimize2,
  Pin,
  PinOff,
  Plus,
  Search,
  StickyNote,
  Trash2,
  X,
} from 'lucide-react'
import { SegmentedControl } from '@/components/app/SegmentedControl'
import { EmptyState } from '@/components/app/EmptyState'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { RichEditor } from '@/components/ui/rich-editor'
import { useToast } from '@/components/ui/use-toast'
import { PageHeader } from '@/components/app/PageHeader'
import { formatDateTime } from '@/lib/formatters'
import { apiFetch } from '@/lib/api'
import { sanitizeRichHtml, stripRichText } from '@/lib/sanitize'

function stripHtml(html) {
  return stripRichText(html)
}

function wordCount(text) {
  const plain = stripHtml(text)
  if (!plain) return 0
  return plain.trim().split(/\s+/).filter(Boolean).length
}

export default function Notes() {
  const [notes, setNotes] = useState([])
  const [isLoading, setIsLoading] = useState(true)
  const [searchQuery, setSearchQuery] = useState('')
  const [kindFilter, setKindFilter] = useState('all')
  const [isDialogOpen, setIsDialogOpen] = useState(false)
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false)
  const [currentNote, setCurrentNote] = useState(null)
  const [noteToDelete, setNoteToDelete] = useState(null)
  const [formData, setFormData] = useState({ title: '', content: '' })
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false)
  const [showUnsavedWarning, setShowUnsavedWarning] = useState(false)
  const [formErrors, setFormErrors] = useState({})
  const [isFullscreen, setIsFullscreen] = useState(false)
  const originalFormData = useRef({ title: '', content: '' })
  const { toast } = useToast()

  const fetchNotes = useCallback(async () => {
    try {
      setIsLoading(true)
      const response = await apiFetch('/api/notes')
      if (!response.ok) throw new Error('Failed to fetch notes')
      const data = await response.json()
      setNotes(data)
    } catch (error) {
      toast.error('Failed to load notes', error.message)
    } finally {
      setIsLoading(false)
    }
  }, [toast])

  useEffect(() => { fetchNotes() }, [fetchNotes])

  useEffect(() => {
    const normalizeContent = (content) => (!content || content === '<p></p>' ? '' : content)
    setHasUnsavedChanges(
      formData.title !== originalFormData.current.title ||
        normalizeContent(formData.content) !== normalizeContent(originalFormData.current.content),
    )
  }, [formData])

  const filteredNotes = useMemo(() => {
    const query = searchQuery.trim().toLowerCase()
    const scopedNotes =
      kindFilter === 'all'
        ? notes
        : notes.filter((note) => String(note.kind || 'note') === kindFilter)

    if (!query) return scopedNotes

    return scopedNotes.filter(
      (note) =>
        String(note.title || '').toLowerCase().includes(query) ||
        stripHtml(note.content).toLowerCase().includes(query),
    )
  }, [kindFilter, notes, searchQuery])

  const pinnedNotes = useMemo(() => filteredNotes.filter((n) => n.is_pinned), [filteredNotes])
  const unpinnedNotes = useMemo(() => filteredNotes.filter((n) => !n.is_pinned), [filteredNotes])

  const filterItems = useMemo(
    () => [
      { id: 'all', label: `All (${notes.length})` },
      { id: 'note', label: `Notes (${notes.filter((n) => String(n.kind || 'note') === 'note').length})` },
      { id: 'journal', label: `Journals (${notes.filter((n) => String(n.kind || 'note') === 'journal').length})` },
    ],
    [notes],
  )

  const validateForm = () => {
    const errors = {}
    if (!formData.title.trim()) errors.title = 'Title is required'
    if (formData.title.length > 100) errors.title = 'Title must be under 100 characters'
    setFormErrors(errors)
    return Object.keys(errors).length === 0
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (!validateForm()) return

    setIsSubmitting(true)
    try {
      const url = currentNote ? `/api/notes/${currentNote.id}` : '/api/notes'
      const method = currentNote ? 'PATCH' : 'POST'
      const payload = {
        ...formData,
        content: sanitizeRichHtml(formData.content),
      }
      const response = await apiFetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      if (!response.ok) throw new Error(currentNote ? 'Failed to update note' : 'Failed to create note')

      await fetchNotes()
      setIsDialogOpen(false)
      setFormData({ title: '', content: '' })
      setCurrentNote(null)
      setHasUnsavedChanges(false)
      setFormErrors({})
      toast.success(currentNote ? 'Note updated' : 'Note created')
    } catch (error) {
      toast.error('Failed to save note', error.message)
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleDelete = async () => {
    setIsDeleting(true)
    try {
      const response = await apiFetch(`/api/notes/${noteToDelete.id}`, { method: 'DELETE' })
      if (!response.ok) throw new Error('Failed to delete note')
      setIsDeleteDialogOpen(false)
      setNoteToDelete(null)
      toast.success('Note deleted')
      await fetchNotes()
    } catch (error) {
      toast.error('Failed to delete note', error.message)
    } finally {
      setIsDeleting(false)
    }
  }

  const handleTogglePin = async (note) => {
    try {
      const response = await apiFetch(`/api/notes/${note.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ is_pinned: note.is_pinned ? 0 : 1 }),
      })
      if (!response.ok) throw new Error('Failed to update pin')
      await fetchNotes()
      toast.success(note.is_pinned ? 'Unpinned' : 'Pinned')
    } catch (error) {
      toast.error('Failed to update note', error.message)
    }
  }

  const openNewDialog = () => {
    setCurrentNote(null)
    setFormData({ title: '', content: '' })
    originalFormData.current = { title: '', content: '' }
    setHasUnsavedChanges(false)
    setFormErrors({})
    setIsDialogOpen(true)
  }

  const handleEdit = (note) => {
    setCurrentNote(note)
    setFormData({ title: note.title, content: note.content })
    originalFormData.current = { title: note.title, content: note.content }
    setFormErrors({})
    setHasUnsavedChanges(false)
    setIsDialogOpen(true)
  }

  const handleDialogClose = (open) => {
    if (!open && hasUnsavedChanges) {
      setShowUnsavedWarning(true)
      return
    }

    setIsDialogOpen(open)
    if (!open) {
      setFormData({ title: '', content: '' })
      setCurrentNote(null)
      setFormErrors({})
      setHasUnsavedChanges(false)
      setIsFullscreen(false)
    }
  }

  const renderNoteCard = (note) => {
    const isJournal = note.kind === 'journal'
    const safeContent = sanitizeRichHtml(note.content)
    const words = wordCount(safeContent)

    return (
      <article
        key={note.id}
        className={`surface-panel flex h-full flex-col overflow-hidden ${isJournal ? 'border-l-2 border-l-amber-400/60' : ''}`}
      >
        <div className="flex items-start justify-between gap-2 px-5 pt-4 pb-0">
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-base font-semibold text-foreground" title={note.title}>{note.title}</h2>
            <div className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
              <span className={isJournal ? 'font-medium text-amber-600 dark:text-amber-400' : ''}>
                {isJournal ? 'Journal' : 'Note'}
              </span>
              <span aria-hidden="true">·</span>
              <span>{formatDateTime(note.updated_at || note.created_at)}</span>
              {words > 0 ? (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{words} words</span>
                </>
              ) : null}
            </div>
          </div>
          <div className="flex items-center gap-0.5">
            <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => handleTogglePin(note)} aria-label={note.is_pinned ? 'Unpin' : 'Pin'}>
              {note.is_pinned ? <PinOff className="h-3.5 w-3.5" /> : <Pin className="h-3.5 w-3.5" />}
            </Button>
            <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => handleEdit(note)} aria-label={`Edit ${note.title}`}>
              <Edit className="h-3.5 w-3.5" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              onClick={() => { setNoteToDelete(note); setIsDeleteDialogOpen(true) }}
              aria-label={`Delete ${note.title}`}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
        {safeContent && stripHtml(safeContent).trim() ? (
          <div
            className="mt-2 flex-1 px-5 pb-4 line-clamp-6 text-sm leading-relaxed text-muted-foreground [&_blockquote]:border-l-2 [&_blockquote]:border-border [&_blockquote]:pl-2 [&_blockquote]:italic [&_code]:rounded [&_code]:bg-muted [&_code]:px-1 [&_code]:text-xs [&_h1]:text-sm [&_h1]:font-semibold [&_h2]:text-sm [&_h2]:font-medium [&_ol]:list-decimal [&_ol]:pl-4 [&_ul]:list-disc [&_ul]:pl-4"
            dangerouslySetInnerHTML={{ __html: safeContent }}
          />
        ) : (
          <p className="mt-2 flex-1 px-5 pb-4 text-sm leading-relaxed text-muted-foreground italic">
            No content yet
          </p>
        )}
      </article>
    )
  }

  if (isLoading && !notes.length) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    )
  }

  const emptyTitle = searchQuery
    ? 'No matching notes'
    : kindFilter === 'journal'
      ? 'No journal entries yet'
      : 'No notes yet'

  const emptyDescription = searchQuery
    ? 'Try a different query or clear the search.'
    : kindFilter === 'journal'
      ? 'Journals capture reflections and longer-form writing.'
      : 'Start capturing ideas, references, and quick thoughts.'

  return (
    <div className="space-y-5">
      <PageHeader
        title="Notes"
        description="Capture and revisit notes and journals."
        actions={
          <Button onClick={openNewDialog}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            New Note
          </Button>
        }
      />

      <div className="surface-panel p-3">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative max-w-md flex-1">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input
              name="note_search"
              placeholder="Search notes…"
              className="pl-10 pr-10"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
            />
            {searchQuery ? (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground transition-colors hover:text-foreground"
                aria-label="Clear search"
              >
                <X className="h-4 w-4" />
              </button>
            ) : null}
          </div>
          <SegmentedControl items={filterItems} value={kindFilter} onChange={setKindFilter} className="w-full max-w-full lg:w-auto" />
        </div>
      </div>

      {filteredNotes.length ? (
        <div className="space-y-5">
          {pinnedNotes.length > 0 ? (
            <div className="space-y-3">
              <p className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-[0.12em] text-muted-foreground">
                <Pin className="h-3 w-3" aria-hidden="true" />
                Pinned
              </p>
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {pinnedNotes.map(renderNoteCard)}
              </div>
            </div>
          ) : null}

          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {unpinnedNotes.map(renderNoteCard)}
          </div>
        </div>
      ) : (
        <EmptyState
          icon={StickyNote}
          title={emptyTitle}
          description={emptyDescription}
          action={!searchQuery ? (
            <Button onClick={openNewDialog}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Create Note
            </Button>
          ) : null}
        />
      )}

      {/* Create/Edit Dialog */}
      <Dialog open={isDialogOpen} onOpenChange={handleDialogClose}>
        <DialogContent
          className={
            isFullscreen
              ? 'flex h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-none flex-col'
              : 'max-w-2xl'
          }
          showCloseButton={false}
        >
          <DialogHeader>
            <div className="flex items-center justify-between gap-2">
              <div>
                <DialogTitle>{currentNote ? 'Edit Note' : 'New Note'}</DialogTitle>
                <DialogDescription>Short title, easy-to-scan body.</DialogDescription>
              </div>
              <div className="flex items-center gap-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8"
                  onClick={() => setIsFullscreen((currentValue) => !currentValue)}
                  aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
                >
                  {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8"
                  onClick={() => handleDialogClose(false)}
                  aria-label="Close editor"
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
            </div>
          </DialogHeader>
          <form onSubmit={handleSubmit} className={`space-y-4 ${isFullscreen ? 'flex min-h-0 flex-1 flex-col' : ''}`}>
            <div className="space-y-2">
              <Label htmlFor="title">Title</Label>
              <Input
                id="title"
                name="title"
                value={formData.title}
                onChange={(event) => {
                  setFormData({ ...formData, title: event.target.value })
                  if (formErrors.title) setFormErrors({ ...formErrors, title: '' })
                }}
                className={formErrors.title ? 'border-destructive' : ''}
                disabled={isSubmitting}
                autoFocus
              />
              {formErrors.title ? <p className="text-sm text-destructive">{formErrors.title}</p> : null}
            </div>
            <div className="space-y-2">
              <Label htmlFor="content">Content</Label>
              <RichEditor
                content={formData.content}
                onChange={(content) => setFormData({ ...formData, content })}
                disabled={isSubmitting}
                placeholder="Write your note…"
                fullscreen={isFullscreen}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => handleDialogClose(false)} disabled={isSubmitting}>
                Cancel
              </Button>
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              {currentNote ? 'Update' : 'Create'}
            </Button>
          </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Unsaved warning */}
      <Dialog open={showUnsavedWarning} onOpenChange={setShowUnsavedWarning}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Discard Changes</DialogTitle>
            <DialogDescription>You have unsaved edits.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowUnsavedWarning(false)}>Keep Editing</Button>
            <Button
              variant="destructive"
              onClick={() => {
                setShowUnsavedWarning(false)
                setIsDialogOpen(false)
                setFormData({ title: '', content: '' })
                setCurrentNote(null)
                setHasUnsavedChanges(false)
                setFormErrors({})
                setIsFullscreen(false)
              }}
            >
              Discard
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete confirmation */}
      <Dialog open={isDeleteDialogOpen} onOpenChange={setIsDeleteDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete Note</DialogTitle>
            <DialogDescription>This note will be removed permanently.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsDeleteDialogOpen(false)}>Cancel</Button>
            <Button variant="destructive" onClick={handleDelete} disabled={isDeleting}>
              {isDeleting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
