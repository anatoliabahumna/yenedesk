import { useEffect, useMemo, useState } from 'react'
import { Loader2, Pencil, RefreshCcw, XCircle, CheckCircle2, Sparkles } from 'lucide-react'
import { Masthead } from '@/components/app/Masthead'
import { SectionCard } from '@/components/app/SectionCard'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { KbdChip } from '@/components/ui/kbd-chip'
import { ListRow } from '@/components/ui/list-row'
import { Select } from '@/components/ui/select'
import { Surface } from '@/components/ui/surface'
import { Textarea } from '@/components/ui/textarea'
import { useToast } from '@/components/ui/use-toast'
import { useInboxData } from '@/hooks/useInboxData'
import { formatDateTime } from '@/lib/formatters'
import { useDeskChatContext } from '@/contexts/DeskChatContext'

function formatActionSummary(action) {
  if (action.kind === 'note' || action.kind === 'journal') {
    const tags = action.tags?.length ? ` · #${action.tags.join(' #')}` : ''
    return `${action.kind === 'journal' ? 'Journal' : 'Note'} · ${action.title}${tags}`
  }

  if (action.kind === 'reminder') {
    return `Reminder · ${action.content}${action.recurrence_rule ? ` · ${action.recurrence_rule}` : ''}`
  }

  if (action.kind === 'task') {
    return `${action.type === 'focus' ? 'Focus' : 'Task'} · ${action.content}${action.recurrence_rule ? ` · ${action.recurrence_rule}` : ''}`
  }

  if (action.kind === 'workout') {
    return `Workout · ${action.type || 'Gym'} on ${action.date}`
  }

  if (action.kind === 'expense') {
    return `${action.category_kind === 'income' ? 'Income' : 'Expense'} · ${action.category_name || action.category_hint} · ${action.amount}`
  }

  if (action.kind === 'budget') {
    return `Budget · ${action.category_name} · ${action.amount}${action.month ? ` · ${action.month}` : ''}`
  }

  if (action.kind === 'meal') {
    return `Meal · ${action.type} on ${action.date}`
  }

  return action.kind
}

function DraftActionEditor({ action, onChange }) {
  if (action.kind === 'note' || action.kind === 'journal') {
    return (
      <div className="space-y-3">
        <Input value={action.title} onChange={(event) => onChange({ ...action, title: event.target.value })} />
        <Textarea value={action.content} onChange={(event) => onChange({ ...action, content: event.target.value })} className="min-h-[140px]" />
        <Input value={(action.tags || []).join(', ')} onChange={(event) => onChange({ ...action, tags: event.target.value.split(',').map((tag) => tag.trim()).filter(Boolean) })} placeholder="Tags" />
      </div>
    )
  }

  if (action.kind === 'reminder') {
    return (
      <div className="space-y-3">
        <Input value={action.content} onChange={(event) => onChange({ ...action, content: event.target.value })} />
        <Input
          value={action.due_date || ''}
          onChange={(event) => onChange({ ...action, due_date: event.target.value || null })}
          placeholder="YYYY-MM-DD or ISO datetime"
        />
        <Input value={action.recurrence_rule || ''} onChange={(event) => onChange({ ...action, recurrence_rule: event.target.value || null })} placeholder="Repeat rule, e.g. weekdays@09:00" />
        <Textarea value={(action.subtasks || []).join('\n')} onChange={(event) => onChange({ ...action, subtasks: event.target.value.split('\n').map((item) => item.trim()).filter(Boolean) })} placeholder="Subtasks, one per line" />
      </div>
    )
  }

  if (action.kind === 'task') {
    return (
      <div className="space-y-3">
        <Input value={action.content} onChange={(event) => onChange({ ...action, content: event.target.value })} />
        <Select value={action.type || 'general'} onChange={(event) => onChange({ ...action, type: event.target.value })}>
          <option value="general">General</option>
          <option value="focus">Focus</option>
        </Select>
        <Input
          value={action.due_date || ''}
          onChange={(event) => onChange({ ...action, due_date: event.target.value || null })}
          placeholder="Optional due date"
        />
        <Input value={action.recurrence_rule || ''} onChange={(event) => onChange({ ...action, recurrence_rule: event.target.value || null })} placeholder="Repeat rule" />
        <Textarea value={(action.subtasks || []).join('\n')} onChange={(event) => onChange({ ...action, subtasks: event.target.value.split('\n').map((item) => item.trim()).filter(Boolean) })} placeholder="Subtasks, one per line" />
      </div>
    )
  }

  if (action.kind === 'workout') {
    return (
      <div className="grid gap-3 md:grid-cols-2">
        <Input value={action.date} onChange={(event) => onChange({ ...action, date: event.target.value })} placeholder="YYYY-MM-DD" />
        <Select value={action.type || 'Gym'} onChange={(event) => onChange({ ...action, type: event.target.value })}>
          <option value="Gym">Gym</option>
          <option value="Running">Running</option>
          <option value="Cycling">Cycling</option>
          <option value="Walking">Walking</option>
          <option value="Yoga">Yoga</option>
          <option value="Sports">Sports</option>
        </Select>
        <Input type="number" value={action.duration_minutes} onChange={(event) => onChange({ ...action, duration_minutes: Number(event.target.value || 0) })} placeholder="Minutes" />
        <Input type="number" value={action.calories_burned} onChange={(event) => onChange({ ...action, calories_burned: Number(event.target.value || 0) })} placeholder="Calories" />
        <Input type="number" value={action.steps} onChange={(event) => onChange({ ...action, steps: Number(event.target.value || 0) })} placeholder="Steps" />
        <Input value={action.note || ''} onChange={(event) => onChange({ ...action, note: event.target.value })} placeholder="Optional note" />
      </div>
    )
  }

  if (action.kind === 'expense') {
    return (
      <div className="grid gap-3 md:grid-cols-2">
        <Input type="number" step="0.01" value={action.amount} onChange={(event) => onChange({ ...action, amount: Number(event.target.value || 0) })} placeholder="Amount" />
        <Input value={action.date} onChange={(event) => onChange({ ...action, date: event.target.value })} placeholder="YYYY-MM-DD" />
        <Input value={action.category_name || action.category_hint || ''} onChange={(event) => onChange({ ...action, category_name: event.target.value })} placeholder="Category" />
        <Select value={action.category_kind || 'expense'} onChange={(event) => onChange({ ...action, category_kind: event.target.value })}>
          <option value="expense">Expense</option>
          <option value="income">Income</option>
        </Select>
        <Input value={action.recurrence_rule || ''} onChange={(event) => onChange({ ...action, recurrence_rule: event.target.value || null })} placeholder="Repeat rule" />
        <Textarea value={action.note || ''} onChange={(event) => onChange({ ...action, note: event.target.value })} placeholder="Optional note" className="md:col-span-2" />
      </div>
    )
  }

  if (action.kind === 'budget') {
    return (
      <div className="grid gap-3 md:grid-cols-3">
        <Input value={action.category_name} onChange={(event) => onChange({ ...action, category_name: event.target.value })} placeholder="Category" />
        <Input type="number" step="0.01" value={action.amount} onChange={(event) => onChange({ ...action, amount: Number(event.target.value || 0) })} placeholder="Amount" />
        <Input value={action.month || ''} onChange={(event) => onChange({ ...action, month: event.target.value || undefined })} placeholder="YYYY-MM" />
      </div>
    )
  }

  if (action.kind === 'meal') {
    return (
      <div className="grid gap-3 md:grid-cols-2">
        <Input value={action.date} onChange={(event) => onChange({ ...action, date: event.target.value })} placeholder="YYYY-MM-DD" />
        <Select value={action.type || 'dinner'} onChange={(event) => onChange({ ...action, type: event.target.value })}>
          <option value="breakfast">Breakfast</option>
          <option value="lunch">Lunch</option>
          <option value="dinner">Dinner</option>
          <option value="snack">Snack</option>
        </Select>
        <Textarea value={action.note || ''} onChange={(event) => onChange({ ...action, note: event.target.value })} placeholder="Meal note" className="md:col-span-2" />
      </div>
    )
  }

  return null
}

export default function InboxPage() {
  const { toast } = useToast()
  const { pending, recent, isLoading, fetchInbox, confirmIngestion, cancelIngestion, updateIngestion } = useInboxData(toast)
  const [busyId, setBusyId] = useState(null)
  const [editingIngestion, setEditingIngestion] = useState(null)
  const [draftActions, setDraftActions] = useState([])
  const [isSavingEdit, setIsSavingEdit] = useState(false)
  const [selectedId, setSelectedId] = useState(null)

  let openWithSeed = null
  try {
    const context = useDeskChatContext()
    openWithSeed = context?.openWithSeed
  } catch (e) {
    // Ignored in test environment
  }

  const hasItems = useMemo(() => pending.length > 0 || recent.length > 0, [pending.length, recent.length])
  const selectedIndex = useMemo(() => {
    const index = pending.findIndex((ingestion) => String(ingestion.id) === String(selectedId))
    return index >= 0 ? index : 0
  }, [pending, selectedId])
  const selectedIngestion = useMemo(
    () => pending.find((ingestion) => String(ingestion.id) === String(selectedId)) || pending[0] || null,
    [pending, selectedId],
  )
  const sourceBreakdown = useMemo(() => pending.reduce((breakdown, ingestion) => {
    const provider = ingestion.provider || 'manual'
    breakdown[provider] = (breakdown[provider] || 0) + 1
    return breakdown
  }, {}), [pending])
  const sourceLabel = Object.entries(sourceBreakdown)
    .map(([provider, count]) => `${provider} ${count}`)
    .join(' · ') || 'No sources'

  const openEditor = (ingestion) => {
    setEditingIngestion(ingestion)
    setDraftActions(JSON.parse(JSON.stringify(ingestion.draft_actions || [])))
  }

  const selectByIndex = (nextIndex) => {
    const next = pending[nextIndex]
    if (next) setSelectedId(next.id)
  }

  const handleApply = async (ingestionId) => {
    try {
      setBusyId(ingestionId)
      await confirmIngestion(ingestionId)
      toast.success('Capture applied')
    } catch (error) {
      toast.error('Apply failed', error.message)
    } finally {
      setBusyId(null)
    }
  }

  const handleReject = async (ingestionId) => {
    try {
      setBusyId(ingestionId)
      await cancelIngestion(ingestionId)
      toast.success('Capture rejected')
    } catch (error) {
      toast.error('Reject failed', error.message)
    } finally {
      setBusyId(null)
    }
  }

  useEffect(() => {
    if (!pending.length) {
      setSelectedId(null)
      return
    }
    if (!selectedIngestion) setSelectedId(pending[0].id)
  }, [pending, selectedIngestion])

  useEffect(() => {
    const handler = (event) => {
      if (editingIngestion) return
      if (event.target instanceof HTMLElement && event.target.closest('input, textarea, select, button, [contenteditable="true"]')) return
      const key = event.key.toLowerCase()

      if (key === 'j') {
        event.preventDefault()
        selectByIndex(Math.min(selectedIndex + 1, Math.max(pending.length - 1, 0)))
      }
      if (key === 'k') {
        event.preventDefault()
        selectByIndex(Math.max(selectedIndex - 1, 0))
      }
      if (key === 'a' && selectedIngestion) {
        event.preventDefault()
        handleApply(selectedIngestion.id)
      }
      if (key === 'r' && selectedIngestion) {
        event.preventDefault()
        handleReject(selectedIngestion.id)
      }
      if (key === 'e' && selectedIngestion) {
        event.preventDefault()
        openEditor(selectedIngestion)
      }
    }

    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [editingIngestion, pending, selectedIndex, selectedIngestion])

  if (isLoading) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <Masthead
        module="inbox"
        kicker="Triage"
        title="Inbox"
        artifact={(
          <div className="w-full min-w-56 rounded-md border border-border bg-surface-muted/70 p-3 md:w-72">
            <p className="font-data text-3xl font-semibold leading-none text-foreground">{pending.length}</p>
            <p className="mt-1 text-xs uppercase text-muted-foreground">pending</p>
            <p className="mt-3 text-sm text-muted-foreground">{sourceLabel}</p>
          </div>
        )}
      >
        Review parsed captures in a dense list/detail bench before they become workspace records.
      </Masthead>

      <Surface className="flex flex-wrap items-center justify-between gap-3 p-3">
        <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
          <KbdChip>J</KbdChip><span>next</span>
          <KbdChip>K</KbdChip><span>previous</span>
          <KbdChip>A</KbdChip><span>apply</span>
          <KbdChip>R</KbdChip><span>reject</span>
          <KbdChip>E</KbdChip><span>edit</span>
        </div>
        <Button variant="outline" onClick={() => fetchInbox()}>
          <RefreshCcw className="h-4 w-4" aria-hidden="true" />
          Refresh
        </Button>
      </Surface>

      {!hasItems ? (
        <SectionCard
          title="Inbox"
          description="No pending or recent captures."
        >
          <p className="text-sm text-muted-foreground">
            Structured drafts from connected capture flows will land here with Apply, Reject, and Edit controls.
          </p>
        </SectionCard>
      ) : null}

      {pending.length ? (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,0.9fr)_minmax(20rem,1.1fr)]">
          <section className="rounded-md border border-border/70 bg-transparent">
            <div className="border-b border-border/70 px-4 py-3">
              <h2 className="text-sm font-semibold text-foreground">Pending</h2>
              <p className="text-xs text-muted-foreground">Captures waiting for an apply, reject, or edit decision.</p>
            </div>
            <div className="px-3 py-2">
              {pending.map((ingestion) => (
                <ListRow
                  key={ingestion.id}
                  selected={String(selectedIngestion?.id) === String(ingestion.id)}
                  aria-selected={String(selectedIngestion?.id) === String(ingestion.id) ? 'true' : undefined}
                  onClick={() => setSelectedId(ingestion.id)}
                  title={ingestion.raw_text || 'Pending capture'}
                  subtitle={`${ingestion.provider} · ${formatDateTime(ingestion.created_at)}`}
                  meta={`${ingestion.draft_actions?.length || 0} action${ingestion.draft_actions?.length === 1 ? '' : 's'}`}
                  trailing={openWithSeed ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 text-primary hover:text-primary hover:bg-primary/5 rounded-full"
                      onClick={(e) => {
                        e.stopPropagation()
                        openWithSeed({
                          ref: { module: 'inbox', id: ingestion.id, title: ingestion.raw_text || 'Pending capture', raw: ingestion },
                          prompt: `About capture "${ingestion.raw_text || 'Pending capture'}": `
                        })
                      }}
                      aria-label={`Ask about ${ingestion.raw_text || 'Pending capture'}`}
                    >
                      <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                  ) : null}
                />
              ))}
            </div>
          </section>

          <section className="rounded-md border border-border/70 bg-transparent">
            <div className="border-b border-border/70 px-4 py-3">
              <h2 className="text-sm font-semibold text-foreground">Capture Detail</h2>
              <p className="text-xs text-muted-foreground">Review the parsed actions before they are applied.</p>
            </div>
            <div className="space-y-4 px-4 py-4">
              {selectedIngestion ? (
                <>
                  <div>
                    <p className="text-sm font-semibold text-foreground">{selectedIngestion.raw_text}</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {selectedIngestion.provider} · {formatDateTime(selectedIngestion.created_at)}
                    </p>
                  </div>

                  <div className="space-y-2">
                    {(selectedIngestion.draft_actions || []).map((action, index) => (
                      <ListRow
                        key={`${selectedIngestion.id}-${index}`}
                        title={formatActionSummary(action)}
                        trailing={<Badge tone="neutral">{action.kind}</Badge>}
                      />
                    ))}
                  </div>

                  <div className="flex flex-wrap gap-2 border-t border-border pt-4">
                    {openWithSeed && (
                      <Button
                        variant="outline"
                        onClick={() => openWithSeed({
                          ref: { module: 'inbox', id: selectedIngestion.id, title: selectedIngestion.raw_text || 'Pending capture', raw: selectedIngestion },
                          prompt: `About capture "${selectedIngestion.raw_text || 'Pending capture'}": `
                        })}
                      >
                        <Sparkles className="h-4 w-4 text-primary" aria-hidden="true" />
                        Ask about this
                      </Button>
                    )}
                    <Button variant="outline" onClick={() => openEditor(selectedIngestion)}>
                      <Pencil className="h-4 w-4" aria-hidden="true" />
                      Edit
                    </Button>
                    <Button
                      variant="outline"
                      className="text-destructive hover:text-destructive"
                      onClick={() => handleReject(selectedIngestion.id)}
                      disabled={busyId === selectedIngestion.id}
                    >
                      <XCircle className="h-4 w-4" aria-hidden="true" />
                      Reject
                    </Button>
                    <Button onClick={() => handleApply(selectedIngestion.id)} disabled={busyId === selectedIngestion.id}>
                      {busyId === selectedIngestion.id ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <CheckCircle2 className="h-4 w-4" aria-hidden="true" />}
                      Apply
                    </Button>
                  </div>
                </>
              ) : null}
            </div>
          </section>
        </div>
      ) : null}

      {recent.length ? (
        <section className="rounded-md border border-border/70 bg-transparent">
          <details open>
            <summary className="cursor-pointer border-b border-border/70 p-4 text-sm font-semibold text-foreground md:p-5">
              Recent activity
            </summary>
            <div className="px-3 py-2">
              {recent.map((ingestion) => (
                <ListRow
                  key={ingestion.id}
                  title={ingestion.raw_text}
                  subtitle={`${ingestion.status} · ${formatDateTime(ingestion.created_at)}`}
                  meta={`${ingestion.draft_actions?.length || 0} action${ingestion.draft_actions?.length === 1 ? '' : 's'}`}
                />
              ))}
            </div>
          </details>
        </section>
      ) : null}

      <Dialog open={Boolean(editingIngestion)} onOpenChange={(open) => !open && setEditingIngestion(null)}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>Edit Capture</DialogTitle>
            <DialogDescription>
              Adjust the parsed actions before they are applied to the workspace.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-5">
            {draftActions.map((action, index) => (
              <div key={`${action.kind}-${index}`} className="space-y-3 border-y border-border/70 py-3">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-sm font-semibold text-foreground">{formatActionSummary(action)}</p>
                  <Badge tone="neutral">{action.kind}</Badge>
                </div>
                <DraftActionEditor
                  action={action}
                  onChange={(nextAction) => {
                    setDraftActions((current) => current.map((item, actionIndex) => (
                      actionIndex === index ? nextAction : item
                    )))
                  }}
                />
              </div>
            ))}
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setEditingIngestion(null)}>
              Close
            </Button>
            <Button
              type="button"
              disabled={isSavingEdit || !editingIngestion}
              onClick={async () => {
                if (!editingIngestion) return

                try {
                  setIsSavingEdit(true)
                  await updateIngestion(editingIngestion.id, draftActions)
                  toast.success('Capture updated')
                  setEditingIngestion(null)
                } catch (error) {
                  toast.error('Edit failed', error.message)
                } finally {
                  setIsSavingEdit(false)
                }
              }}
            >
              {isSavingEdit ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
              Save Changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
