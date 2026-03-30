import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Edit, Loader2, Plus, Search, StickyNote, Trash2, X } from 'lucide-react'
import { SegmentedControl } from '@/components/app/SegmentedControl'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { useToast } from '@/components/ui/use-toast'
import { PageHeader } from '@/components/app/PageHeader'
import { formatDateTime } from '@/lib/formatters'
import { apiFetch } from '@/lib/api'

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

  useEffect(() => {
    fetchNotes()
  }, [fetchNotes])

  useEffect(() => {
    setHasUnsavedChanges(
      formData.title !== originalFormData.current.title || formData.content !== originalFormData.current.content,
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
        String(note.content || '').toLowerCase().includes(query),
    )
  }, [kindFilter, notes, searchQuery])

  const filterItems = useMemo(
    () => [
      { id: 'all', label: `All (${notes.length})` },
      {
        id: 'note',
        label: `Notes (${notes.filter((note) => String(note.kind || 'note') === 'note').length})`,
      },
      {
        id: 'journal',
        label: `Journals (${notes.filter((note) => String(note.kind || 'note') === 'journal').length})`,
      },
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
      const response = await apiFetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(formData),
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
    }
  }

  if (isLoading && !notes.length) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Notes"
        description="Capture notes and journals quickly, then return to them with search and lightweight editing."
        actions={
          <Button onClick={openNewDialog}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            New Note
          </Button>
        }
      />

      <div className="surface-panel p-4">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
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
                aria-label="Clear note search"
              >
                <X className="h-4 w-4" />
              </button>
            ) : null}
          </div>

          <SegmentedControl
            items={filterItems}
            value={kindFilter}
            onChange={setKindFilter}
            className="w-full max-w-full lg:w-auto"
          />
        </div>
      </div>

      {filteredNotes.length ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredNotes.map((note) => (
            <article key={note.id} className="surface-panel flex h-full flex-col p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="truncate text-lg font-semibold text-foreground" title={note.title}>{note.title}</h2>
                    <span className="rounded-full border border-border/70 bg-muted px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                      {note.kind === 'journal' ? 'Journal' : 'Note'}
                    </span>
                  </div>
                  <p className="mt-1 text-xs uppercase tracking-[0.18em] text-muted-foreground">
                    Updated {formatDateTime(note.updated_at || note.created_at)}
                  </p>
                </div>
                <div className="flex items-center gap-1">
                  <Button variant="ghost" size="icon" onClick={() => handleEdit(note)} aria-label={`Edit ${note.title}`}>
                    <Edit className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => {
                      setNoteToDelete(note)
                      setIsDeleteDialogOpen(true)
                    }}
                    aria-label={`Delete ${note.title}`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </div>
              <p className="mt-4 line-clamp-8 whitespace-pre-wrap text-sm leading-6 text-muted-foreground">{note.content || 'No content yet.'}</p>
            </article>
          ))}
        </div>
      ) : (
        <div className="surface-panel flex flex-col items-center justify-center gap-4 p-16 text-center">
          <div className="rounded-full bg-primary/10 p-4 text-primary">
            <StickyNote className="h-8 w-8" aria-hidden="true" />
          </div>
          <div className="space-y-2">
            <p className="text-lg font-semibold text-foreground">
              {searchQuery
                ? 'No matching notes'
                : kindFilter === 'journal'
                  ? 'No journals yet'
                  : kindFilter === 'note'
                    ? 'No notes yet'
                    : 'No notes yet'}
            </p>
            <p className="text-sm text-muted-foreground">
              {searchQuery
                ? 'Try a different query or clear the search.'
                : kindFilter === 'journal'
                  ? 'Journal entries created by the Telegram AI flow will appear here.'
                  : 'Create the first note to start building your reference shelf.'}
            </p>
          </div>
          {!searchQuery ? (
            <Button onClick={openNewDialog}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Create Note
            </Button>
          ) : null}
        </div>
      )}

      <Dialog open={isDialogOpen} onOpenChange={handleDialogClose}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{currentNote ? 'Edit Note' : 'New Note'}</DialogTitle>
            <DialogDescription>Keep the title short and the body easy to scan later.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-4">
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
              <Textarea
                id="content"
                name="content"
                value={formData.content}
                onChange={(event) => setFormData({ ...formData, content: event.target.value })}
                rows={8}
                className="resize-none"
                disabled={isSubmitting}
                placeholder="Capture the note clearly…"
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => handleDialogClose(false)} disabled={isSubmitting}>
                Cancel
              </Button>
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                {currentNote ? 'Update Note' : 'Create Note'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={showUnsavedWarning} onOpenChange={setShowUnsavedWarning}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Discard Changes</DialogTitle>
            <DialogDescription>You have unsaved edits in this note.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowUnsavedWarning(false)}>
              Keep Editing
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                setShowUnsavedWarning(false)
                setIsDialogOpen(false)
                setHasUnsavedChanges(false)
              }}
            >
              Discard Changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={isDeleteDialogOpen} onOpenChange={setIsDeleteDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete Note</DialogTitle>
            <DialogDescription>This note will be removed permanently.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsDeleteDialogOpen(false)}>
              Cancel
            </Button>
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
