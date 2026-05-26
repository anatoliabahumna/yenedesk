import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Edit,
  History,
  LayoutDashboard,
  Loader2,
  Maximize2,
  Minimize2,
  Pin,
  PinOff,
  Plus,
  Search,
  Sparkles,
  StickyNote,
  Tags,
  Trash2,
  X,
} from 'lucide-react'
import { useOptionalDeskChatContext } from '@/contexts/deskChatContextValue'
import { Masthead } from '@/components/app/Masthead'
import { SegmentedControl } from '@/components/app/SegmentedControl'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { ListRow } from '@/components/ui/list-row'
import { Skeleton } from '@/components/ui/skeleton'
import { Surface } from '@/components/ui/surface'
import { useToast } from '@/components/ui/use-toast'
import { formatDateTime } from '@/lib/formatters'
import { apiJsonRequest, apiRequest } from '@/lib/api'
import { queryKeys } from '@/lib/query'
import { sanitizeRichHtml, stripRichText } from '@/lib/sanitize'
import { useDebouncedValue } from '@/hooks/useDebouncedValue'

const EMPTY_ARRAY = []
const RichEditor = lazy(() => import('@/components/ui/rich-editor').then((module) => ({ default: module.RichEditor })))

function stripHtml(html) {
  return stripRichText(html)
}

function wordCount(text) {
  const plain = stripHtml(text)
  if (!plain) return 0
  return plain.trim().split(/\s+/).filter(Boolean).length
}

function snapshotNoteQueries(queryClient) {
  return queryClient.getQueriesData({ queryKey: queryKeys.notesRoot })
}

function rollbackNoteQueries(queryClient, snapshot) {
  for (const [queryKey, data] of snapshot || []) {
    queryClient.setQueryData(queryKey, data)
  }
}

export default function Notes() {
  const openWithSeed = useOptionalDeskChatContext()?.openWithSeed

  const [searchQuery, setSearchQuery] = useState('')
  const [kindFilter, setKindFilter] = useState('all')
  const [tagFilter, setTagFilter] = useState('')
  const [isDialogOpen, setIsDialogOpen] = useState(false)
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false)
  const [historyNote, setHistoryNote] = useState(null)
  const [revisions, setRevisions] = useState([])
  const [currentNote, setCurrentNote] = useState(null)
  const [noteToDelete, setNoteToDelete] = useState(null)
  const [formData, setFormData] = useState({ title: '', content: '' })
  const [tagInput, setTagInput] = useState('')
  const [dashboardPinned, setDashboardPinned] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false)
  const [showUnsavedWarning, setShowUnsavedWarning] = useState(false)
  const [formErrors, setFormErrors] = useState({})
  const [isFullscreen, setIsFullscreen] = useState(false)
  const originalFormData = useRef({ title: '', content: '' })
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const debouncedSearchQuery = useDebouncedValue(searchQuery, 250)
  const trimmedSearchQuery = debouncedSearchQuery.trim()

  const notesQuery = useQuery({
    queryKey: queryKeys.notes({ tag: tagFilter }),
    queryFn: ({ signal }) => {
      const params = new URLSearchParams()
      if (tagFilter) params.set('tag', tagFilter)
      return apiJsonRequest(`/api/notes${params.toString() ? `?${params.toString()}` : ''}`, { signal }, 'Failed to fetch notes')
    },
  })

  const tagsQuery = useQuery({
    queryKey: queryKeys.noteTags,
    queryFn: ({ signal }) => apiJsonRequest('/api/notes/tags', { signal }, 'Failed to fetch tags'),
  })

  const notesSearchQuery = useQuery({
    queryKey: queryKeys.notesSearch({ q: trimmedSearchQuery, limit: 50 }),
    queryFn: ({ signal }) =>
      apiJsonRequest(
        `/api/notes/search?${new URLSearchParams({ q: trimmedSearchQuery, limit: '50' }).toString()}`,
        { signal },
        'Failed to search notes',
      ),
    enabled: Boolean(trimmedSearchQuery),
  })

  const invalidateNotes = useCallback(
    () => queryClient.invalidateQueries({ queryKey: queryKeys.notesRoot }),
    [queryClient],
  )

  useEffect(() => {
    const error = notesQuery.error || tagsQuery.error || notesSearchQuery.error
    if (error) toast.error('Failed to load notes', error.message)
  }, [notesQuery.error, notesSearchQuery.error, tagsQuery.error, toast])

  useEffect(() => {
    const normalizeContent = (content) => (!content || content === '<p></p>' ? '' : content)
    setHasUnsavedChanges(
      formData.title !== originalFormData.current.title ||
        normalizeContent(formData.content) !== normalizeContent(originalFormData.current.content),
    )
  }, [formData])

  const notes = notesQuery.data || EMPTY_ARRAY
  const tags = tagsQuery.data || EMPTY_ARRAY
  const searchResults = notesSearchQuery.data?.results || EMPTY_ARRAY

  const notesById = useMemo(
    () => new Map(notes.map((note) => [note.id, note])),
    [notes],
  )

  const visibleNotes = useMemo(() => {
    if (!trimmedSearchQuery) return notes

    return searchResults
      .map((result) => notesById.get(result.id))
      .filter(Boolean)
  }, [notes, notesById, searchResults, trimmedSearchQuery])

  const filteredNotes = useMemo(
    () =>
      kindFilter === 'all'
        ? visibleNotes
        : visibleNotes.filter((note) => String(note.kind || 'note') === kindFilter),
    [kindFilter, visibleNotes],
  )

  const isLoading =
    notesQuery.isLoading ||
    tagsQuery.isLoading ||
    (Boolean(trimmedSearchQuery) && notesSearchQuery.isLoading)

  const pinnedNotes = useMemo(() => filteredNotes.filter((n) => n.is_pinned), [filteredNotes])
  const unpinnedNotes = useMemo(() => filteredNotes.filter((n) => !n.is_pinned), [filteredNotes])
  const selectedNote = filteredNotes[0] || null
  const totalWords = useMemo(
    () => filteredNotes.reduce((total, note) => total + wordCount(sanitizeRichHtml(note.content)), 0),
    [filteredNotes],
  )
  const lastEditedNote = useMemo(
    () => [...filteredNotes].sort((left, right) => new Date(right.updated_at || right.created_at) - new Date(left.updated_at || left.created_at))[0],
    [filteredNotes],
  )

  const filterItems = useMemo(
    () => [
      { id: 'all', label: `All (${visibleNotes.length})` },
      { id: 'note', label: `Notes (${visibleNotes.filter((n) => String(n.kind || 'note') === 'note').length})` },
      { id: 'journal', label: `Journals (${visibleNotes.filter((n) => String(n.kind || 'note') === 'journal').length})` },
    ],
    [visibleNotes],
  )

  const saveNoteMutation = useMutation({
    mutationFn: ({ currentNote, payload }) => {
      const url = currentNote ? `/api/notes/${currentNote.id}` : '/api/notes'
      const method = currentNote ? 'PATCH' : 'POST'
      return apiJsonRequest(url, { method, body: payload }, currentNote ? 'Failed to update note' : 'Failed to create note')
    },
    onMutate: async ({ currentNote, payload }) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.notesRoot })
      const snapshot = snapshotNoteQueries(queryClient)
      const notesKey = queryKeys.notes({ tag: tagFilter })
      const now = new Date().toISOString()
      const optimisticId = currentNote?.id || `pending-${Date.now()}`
      const optimisticNote = {
        ...(currentNote || {}),
        id: optimisticId,
        title: payload.title,
        content: payload.content,
        kind: currentNote?.kind || 'note',
        tags: payload.tags || [],
        is_pinned: currentNote?.is_pinned || 0,
        is_dashboard_pinned: payload.is_dashboard_pinned,
        created_at: currentNote?.created_at || now,
        updated_at: now,
      }

      queryClient.setQueryData(notesKey, (current = []) => {
        if (!Array.isArray(current)) return current
        if (currentNote) {
          return current.map((note) => (String(note.id) === String(currentNote.id) ? optimisticNote : note))
        }
        return [optimisticNote, ...current]
      })

      return { snapshot, optimisticId }
    },
    onSuccess: (savedNote, _variables, context) => {
      if (savedNote && context?.optimisticId) {
        queryClient.setQueryData(queryKeys.notes({ tag: tagFilter }), (current = []) => (
          Array.isArray(current)
            ? current.map((note) => (String(note.id) === String(context.optimisticId) ? savedNote : note))
            : current
        ))
      }
    },
    onError: (_error, _variables, context) => {
      rollbackNoteQueries(queryClient, context?.snapshot)
    },
    onSettled: invalidateNotes,
  })

  const deleteNoteMutation = useMutation({
    mutationFn: (note) => apiRequest(`/api/notes/${note.id}`, { method: 'DELETE' }, 'Failed to delete note'),
    onSuccess: invalidateNotes,
  })

  const toggleNoteMutation = useMutation({
    mutationFn: ({ note, body }) => apiJsonRequest(`/api/notes/${note.id}`, { method: 'PATCH', body }, 'Failed to update note'),
    onSuccess: invalidateNotes,
  })

  const revisionsMutation = useMutation({
    mutationFn: (note) => apiJsonRequest(`/api/notes/${note.id}/revisions`, {}, 'Failed to load revisions'),
  })

  const restoreRevisionMutation = useMutation({
    mutationFn: ({ historyNote, revision }) =>
      apiJsonRequest(`/api/notes/${historyNote.id}/revisions/${revision.id}/restore`, { method: 'POST' }, 'Failed to restore revision'),
    onSuccess: invalidateNotes,
  })

  const todayJournalMutation = useMutation({
    mutationFn: () => apiJsonRequest('/api/journal/today', { method: 'POST' }, 'Failed to open today journal'),
    onSuccess: invalidateNotes,
  })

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
      const payload = {
        ...formData,
        content: sanitizeRichHtml(formData.content),
        tags: tagInput.split(',').map((tag) => tag.trim()).filter(Boolean),
        is_dashboard_pinned: dashboardPinned ? 1 : 0,
      }

      await saveNoteMutation.mutateAsync({ currentNote, payload })
      setIsDialogOpen(false)
      setFormData({ title: '', content: '' })
      setTagInput('')
      setDashboardPinned(false)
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
      await deleteNoteMutation.mutateAsync(noteToDelete)
      setIsDeleteDialogOpen(false)
      setNoteToDelete(null)
      toast.success('Note deleted')
    } catch (error) {
      toast.error('Failed to delete note', error.message)
    } finally {
      setIsDeleting(false)
    }
  }

  const handleTogglePin = async (note) => {
    try {
      await toggleNoteMutation.mutateAsync({ note, body: { is_pinned: note.is_pinned ? 0 : 1 } })
      toast.success(note.is_pinned ? 'Unpinned' : 'Pinned')
    } catch (error) {
      toast.error('Failed to update note', error.message)
    }
  }

  const handleToggleDashboardPin = async (note) => {
    try {
      await toggleNoteMutation.mutateAsync({
        note,
        body: { is_dashboard_pinned: note.is_dashboard_pinned ? 0 : 1 },
      })
      toast.success(note.is_dashboard_pinned ? 'Removed from dashboard' : 'Pinned to dashboard')
    } catch (error) {
      toast.error('Failed to update note', error.message)
    }
  }

  const openHistory = async (note) => {
    try {
      setHistoryNote(note)
      setRevisions(await revisionsMutation.mutateAsync(note))
    } catch (error) {
      toast.error('Failed to load history', error.message)
    }
  }

  const restoreRevision = async (revision) => {
    if (!historyNote) return
    try {
      await restoreRevisionMutation.mutateAsync({ historyNote, revision })
      toast.success('Revision restored')
      setHistoryNote(null)
      setRevisions([])
    } catch (error) {
      toast.error('Restore failed', error.message)
    }
  }

  const openTodayJournal = async () => {
    try {
      const note = await todayJournalMutation.mutateAsync()
      handleEdit(note)
    } catch (error) {
      toast.error('Journal failed', error.message)
    }
  }

  const openNewDialog = () => {
    setCurrentNote(null)
    setFormData({ title: '', content: '' })
    setTagInput('')
    setDashboardPinned(false)
    originalFormData.current = { title: '', content: '' }
    setHasUnsavedChanges(false)
    setFormErrors({})
    setIsDialogOpen(true)
  }

  const handleEdit = (note) => {
    setCurrentNote(note)
    setFormData({ title: note.title, content: note.content })
    setTagInput((note.tags || []).join(', '))
    setDashboardPinned(Boolean(note.is_dashboard_pinned))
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
      setTagInput('')
      setDashboardPinned(false)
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
    const preview = stripHtml(safeContent).trim()

    return (
      <ListRow
        key={note.id}
        className="items-start"
        title={note.title}
        titleClassName="font-display text-base"
        subtitle={preview || 'No content yet'}
        meta={`${formatDateTime(note.updated_at || note.created_at)}${words > 0 ? ` · ${words} words` : ''}`}
        leading={<Badge tone={isJournal ? 'accent' : 'neutral'}>{isJournal ? 'Journal' : 'Note'}</Badge>}
        trailing={(
          <div className="flex items-center gap-0.5">
            {openWithSeed && (
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7 text-primary hover:text-primary hover:bg-primary/5 rounded-full"
                onClick={() => openWithSeed({
                  ref: { module: 'notes', id: note.id, title: note.title, raw: note },
                  prompt: `About note "${note.title}": `
                })}
                aria-label={`Ask about ${note.title}`}
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
            )}
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              onClick={() => handleToggleDashboardPin(note)}
              aria-label={note.is_dashboard_pinned ? `Remove ${note.title} from dashboard` : `Pin ${note.title} to dashboard`}
            >
              <LayoutDashboard className={`h-3.5 w-3.5 ${note.is_dashboard_pinned ? 'text-primary' : ''}`} aria-hidden="true" />
            </Button>
            <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => handleTogglePin(note)} aria-label={note.is_pinned ? `Unpin ${note.title}` : `Pin ${note.title}`}>
              {note.is_pinned ? <PinOff className="h-3.5 w-3.5" aria-hidden="true" /> : <Pin className="h-3.5 w-3.5" aria-hidden="true" />}
            </Button>
            <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => openHistory(note)} aria-label={`History for ${note.title}`}>
              <History className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
            <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => handleEdit(note)} aria-label={`Edit ${note.title}`}>
              <Edit className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              onClick={() => { setNoteToDelete(note); setIsDeleteDialogOpen(true) }}
              aria-label={`Delete ${note.title}`}
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          </div>
        )}
      >
        {note.tags?.length ? (
          <div className="mt-3 flex flex-wrap gap-1">
            {note.tags.map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={() => setTagFilter(tag)}
                className="inline-flex min-h-7 items-center rounded-md border border-border bg-muted px-2.5 text-xs text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1"
              >
                #{tag}
              </button>
            ))}
          </div>
        ) : null}
      </ListRow>
    )
  }

  if (isLoading && !notes.length) {
    return (
      <div className="grid gap-4 lg:grid-cols-[minmax(18rem,0.75fr)_minmax(0,1.25fr)]" role="status" aria-live="polite">
        <span className="sr-only">Loading notes…</span>
        <Surface className="space-y-3 p-4">
          {Array.from({ length: 5 }).map((_, index) => (
            <div key={index} className="space-y-2">
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="h-3 w-1/2" />
            </div>
          ))}
        </Surface>
        <Surface className="space-y-4 p-5">
          <Skeleton className="h-6 w-40" />
          <Skeleton className="h-48 w-full" />
        </Surface>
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
      <Masthead
        module="notes"
        kicker="Notebook"
        title="Notes"
        artifact={(
          <div className="w-full min-w-56 rounded-md border border-border bg-surface-muted/70 p-3 md:w-72">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <p className="font-data text-2xl font-semibold text-foreground">{filteredNotes.length}</p>
                <p className="text-xs uppercase text-muted-foreground">notes</p>
              </div>
              <div>
                <p className="font-data text-2xl font-semibold text-foreground">{totalWords}</p>
                <p className="text-xs uppercase text-muted-foreground">words</p>
              </div>
            </div>
            <p className="mt-3 text-sm text-muted-foreground">
              {lastEditedNote ? `Last edit ${formatDateTime(lastEditedNote.updated_at || lastEditedNote.created_at)}` : 'No edits yet'}
            </p>
          </div>
        )}
      >
        Search, journals, notes, tags, and revision history stay in one workspace.
      </Masthead>

      <Surface className="flex flex-wrap items-center justify-between gap-3 p-3">
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={openTodayJournal}>
            <StickyNote className="h-4 w-4" aria-hidden="true" />
            Today journal
          </Button>
          <a
            href="/api/notes/export"
            className="inline-flex h-10 items-center justify-center gap-2 rounded-md border border-border bg-background/90 px-4 py-2 text-sm font-medium text-foreground shadow-sm transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            Export
          </a>
        </div>
        <Button onClick={openNewDialog}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          New note
        </Button>
      </Surface>

      <Surface className="p-3">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative max-w-md flex-1">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input
              name="note_search"
              placeholder="Search notes…"
              aria-label="Search notes"
              className="pl-10 pr-10"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
            />
            {searchQuery ? (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                aria-label="Clear search"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            ) : null}
          </div>
          <SegmentedControl items={filterItems} value={kindFilter} onChange={setKindFilter} label="Note filters" className="w-full max-w-full lg:w-auto" />
        </div>
      </Surface>

      {tags.length ? (
        <Surface className="flex flex-wrap items-center gap-2 p-3">
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-muted-foreground">
            <Tags className="h-3.5 w-3.5" aria-hidden="true" />
            Tags
          </span>
          <Button variant={tagFilter ? 'outline' : 'secondary'} size="sm" onClick={() => setTagFilter('')}>
            All
          </Button>
          {tags.map((tag) => (
            <Button
              key={tag.tag}
              variant={tagFilter === tag.tag ? 'secondary' : 'outline'}
              size="sm"
              onClick={() => setTagFilter(tag.tag)}
            >
              #{tag.tag} {tag.count}
            </Button>
          ))}
        </Surface>
      ) : null}

      {filteredNotes.length ? (
        <div className="grid gap-5 lg:grid-cols-[minmax(18rem,0.82fr)_minmax(0,1.18fr)]" data-testid="notes-two-pane">
          <Surface className="space-y-5 p-3" aria-label="Note list pane">
            {pinnedNotes.length > 0 ? (
              <div className="space-y-3">
                <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                  <Pin className="h-3 w-3" aria-hidden="true" />
                  Pinned
                </p>
                <div className="space-y-2">
                  {pinnedNotes.map(renderNoteCard)}
                </div>
              </div>
            ) : null}

            <div className="space-y-2">
              {unpinnedNotes.map(renderNoteCard)}
            </div>
          </Surface>

          <Surface className="min-h-[28rem] p-5" aria-label="Note editor pane">
            {selectedNote ? (
              <div className="flex h-full flex-col">
                <div className="flex flex-col gap-3 border-b border-border pb-4 md:flex-row md:items-start md:justify-between">
                  <div className="min-w-0">
                    <p className="font-data text-xs uppercase text-muted-foreground">{selectedNote.kind === 'journal' ? 'Journal' : 'Note'} preview</p>
                    <h2 className="mt-2 font-display text-2xl font-semibold text-foreground">{selectedNote.title}</h2>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {formatDateTime(selectedNote.updated_at || selectedNote.created_at)} · {wordCount(sanitizeRichHtml(selectedNote.content))} words
                    </p>
                  </div>
                  <Button type="button" variant="outline" onClick={() => handleEdit(selectedNote)}>
                    <Edit className="h-4 w-4" aria-hidden="true" />
                    Edit
                  </Button>
                </div>
                <article
                  className="prose prose-sm mt-5 max-w-none flex-1 text-foreground prose-p:text-muted-foreground dark:prose-invert"
                  dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(selectedNote.content) || '<p>No content yet.</p>' }}
                />
              </div>
            ) : null}
          </Surface>
        </div>
      ) : (
        <Surface className="space-y-4 p-5">
          <div>
            <h2 className="text-sm font-semibold text-foreground">{emptyTitle}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{emptyDescription}</p>
          </div>
          {!searchQuery ? (
            <Button onClick={openNewDialog}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Create note
            </Button>
          ) : null}
        </Surface>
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
                <DialogTitle>{currentNote ? 'Edit note' : 'New note'}</DialogTitle>
                <DialogDescription>Add a title before saving. Body text is optional.</DialogDescription>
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
                  {isFullscreen ? <Minimize2 className="h-4 w-4" aria-hidden="true" /> : <Maximize2 className="h-4 w-4" aria-hidden="true" />}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8"
                  onClick={() => handleDialogClose(false)}
                  aria-label="Close editor"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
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
                aria-invalid={formErrors.title ? 'true' : undefined}
                aria-describedby={formErrors.title ? 'note-title-error' : undefined}
                aria-errormessage={formErrors.title ? 'note-title-error' : undefined}
                disabled={isSubmitting}
                autoFocus
              />
              {formErrors.title ? <p id="note-title-error" className="text-sm text-destructive" role="alert">{formErrors.title}</p> : null}
            </div>
            <div className="space-y-2">
              <Label id="note-content-label">Content</Label>
              <Suspense fallback={<div className="min-h-48 rounded-md border border-border bg-muted/40" />}>
                <RichEditor
                  content={formData.content}
                  onChange={(content) => setFormData({ ...formData, content })}
                  disabled={isSubmitting}
                  placeholder="Write your note…"
                  fullscreen={isFullscreen}
                  ariaLabelledBy="note-content-label"
                />
              </Suspense>
            </div>
            <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_auto] md:items-end">
              <div className="space-y-2">
                <Label htmlFor="tags">Tags</Label>
                <Input
                  id="tags"
                  value={tagInput}
                  onChange={(event) => setTagInput(event.target.value)}
                  placeholder="work, ideas, journal"
                  disabled={isSubmitting}
                />
              </div>
              <label className="flex h-10 items-center gap-2 rounded-md border border-border px-3 text-sm text-muted-foreground">
                <input
                  type="checkbox"
                  checked={dashboardPinned}
                  onChange={(event) => setDashboardPinned(event.target.checked)}
                />
                Dashboard pin
              </label>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => handleDialogClose(false)} disabled={isSubmitting}>
                Cancel
              </Button>
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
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
            <DialogTitle>Discard changes</DialogTitle>
            <DialogDescription>You have unsaved edits.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowUnsavedWarning(false)}>Keep editing</Button>
            <Button
              variant="destructive"
              onClick={() => {
                setShowUnsavedWarning(false)
                setIsDialogOpen(false)
                setFormData({ title: '', content: '' })
                setTagInput('')
                setDashboardPinned(false)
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

      <Dialog open={Boolean(historyNote)} onOpenChange={(open) => {
        if (!open) {
          setHistoryNote(null)
          setRevisions([])
        }
      }}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>History</DialogTitle>
            <DialogDescription>{historyNote?.title || 'Note revisions'}</DialogDescription>
          </DialogHeader>
          <div className="max-h-[60vh] space-y-3 overflow-y-auto">
            {revisions.length ? revisions.map((revision) => (
              <div key={revision.id} className="rounded-lg border border-border bg-muted/20 p-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-foreground">{revision.title}</p>
                    <p className="text-xs text-muted-foreground">{formatDateTime(revision.saved_at)}</p>
                  </div>
                  <Button variant="outline" size="sm" onClick={() => restoreRevision(revision)}>
                    Restore
                  </Button>
                </div>
                <p className="mt-2 line-clamp-3 text-sm text-muted-foreground">{stripHtml(revision.content_html || '')}</p>
              </div>
            )) : (
              <p className="text-sm text-muted-foreground">No revisions yet.</p>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Delete confirmation */}
      <Dialog open={isDeleteDialogOpen} onOpenChange={setIsDeleteDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete note</DialogTitle>
            <DialogDescription>This note will be removed permanently.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsDeleteDialogOpen(false)}>Cancel</Button>
            <Button variant="destructive" onClick={handleDelete} disabled={isDeleting}>
              {isDeleting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
