import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Loader2, Pencil, RefreshCcw, XCircle, CheckCircle2, Sparkles } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { FieldLabel } from '@/components/ui/field-label'
import { Input } from '@/components/ui/input'
import { ListRow } from '@/components/ui/list-row'
import { Select } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { useToast } from '@/components/ui/use-toast'
import { useInboxData } from '@/hooks/useInboxData'
import { formatDateTime } from '@/lib/formatters'
import { useOptionalDeskChatContext } from '@/contexts/deskChatContextValue'
import { YDAskBar, YDKbd, YDPill, YDSectionTitle } from '@/components/app/YDPrimitives'

const RECURRENCE_PLACEHOLDER = 'monthly:1@09:00 or weekdays@08:30'

function DraftField({ id, label, children, className = '' }) {
  return (
    <div className={`space-y-1.5 ${className}`}>
      <FieldLabel htmlFor={id} className="block">{label}</FieldLabel>
      {children}
    </div>
  )
}

function applyErrorMessage(error) {
  const detail = error?.data?.ingestion?.error_message
  if (typeof detail === 'string' && detail.trim()) {
    return detail.trim()
  }
  return error.message
}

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

function DraftActionEditor({ action, onChange, formId }) {
  if (action.kind === 'note' || action.kind === 'journal') {
    return (
      <div className="space-y-3">
        <DraftField id={`${formId}-title`} label="Draft title">
          <Input id={`${formId}-title`} value={action.title || ''} onChange={(event) => onChange({ ...action, title: event.target.value })} />
        </DraftField>
        <DraftField id={`${formId}-content`} label="Draft content">
          <Textarea id={`${formId}-content`} value={action.content || ''} onChange={(event) => onChange({ ...action, content: event.target.value })} className="min-h-[140px]" />
        </DraftField>
        <DraftField id={`${formId}-tags`} label="Draft tags">
          <Input id={`${formId}-tags`} value={(action.tags || []).join(', ')} onChange={(event) => onChange({ ...action, tags: event.target.value.split(',').map((tag) => tag.trim()).filter(Boolean) })} placeholder="Tags separated by comma" />
        </DraftField>
      </div>
    )
  }

  if (action.kind === 'reminder') {
    return (
      <div className="space-y-3">
        <DraftField id={`${formId}-content`} label="Reminder text">
          <Input id={`${formId}-content`} value={action.content || ''} onChange={(event) => onChange({ ...action, content: event.target.value })} />
        </DraftField>
        <DraftField id={`${formId}-due-date`} label="Reminder due date">
          <Input
            id={`${formId}-due-date`}
            value={action.due_date || ''}
            onChange={(event) => onChange({ ...action, due_date: event.target.value || null })}
            placeholder="YYYY-MM-DD or ISO datetime"
          />
        </DraftField>
        <DraftField id={`${formId}-repeat-rule`} label="Reminder repeat rule">
          <Input id={`${formId}-repeat-rule`} value={action.recurrence_rule || ''} onChange={(event) => onChange({ ...action, recurrence_rule: event.target.value || null })} placeholder={RECURRENCE_PLACEHOLDER} />
        </DraftField>
        <DraftField id={`${formId}-subtasks`} label="Reminder subtasks">
          <Textarea id={`${formId}-subtasks`} value={(action.subtasks || []).join('\n')} onChange={(event) => onChange({ ...action, subtasks: event.target.value.split('\n').map((item) => item.trim()).filter(Boolean) })} placeholder="One subtask per line" />
        </DraftField>
      </div>
    )
  }

  if (action.kind === 'task') {
    return (
      <div className="space-y-3">
        <DraftField id={`${formId}-content`} label="Task text">
          <Input id={`${formId}-content`} value={action.content || ''} onChange={(event) => onChange({ ...action, content: event.target.value })} />
        </DraftField>
        <DraftField id={`${formId}-type`} label="Task type">
          <Select id={`${formId}-type`} value={action.type || 'general'} onChange={(event) => onChange({ ...action, type: event.target.value })}>
            <option value="general">General</option>
            <option value="focus">Focus</option>
          </Select>
        </DraftField>
        <DraftField id={`${formId}-due-date`} label="Task due date">
          <Input
            id={`${formId}-due-date`}
            value={action.due_date || ''}
            onChange={(event) => onChange({ ...action, due_date: event.target.value || null })}
            placeholder="YYYY-MM-DD or natural phrase"
          />
        </DraftField>
        <DraftField id={`${formId}-repeat-rule`} label="Task repeat rule">
          <Input id={`${formId}-repeat-rule`} value={action.recurrence_rule || ''} onChange={(event) => onChange({ ...action, recurrence_rule: event.target.value || null })} placeholder={RECURRENCE_PLACEHOLDER} />
        </DraftField>
        <DraftField id={`${formId}-subtasks`} label="Task subtasks">
          <Textarea id={`${formId}-subtasks`} value={(action.subtasks || []).join('\n')} onChange={(event) => onChange({ ...action, subtasks: event.target.value.split('\n').map((item) => item.trim()).filter(Boolean) })} placeholder="One subtask per line" />
        </DraftField>
      </div>
    )
  }

  if (action.kind === 'workout') {
    return (
      <div className="grid gap-3 md:grid-cols-2">
        <DraftField id={`${formId}-date`} label="Workout date">
          <Input id={`${formId}-date`} value={action.date || ''} onChange={(event) => onChange({ ...action, date: event.target.value })} placeholder="YYYY-MM-DD" />
        </DraftField>
        <DraftField id={`${formId}-type`} label="Workout type">
          <Select id={`${formId}-type`} value={action.type || 'Gym'} onChange={(event) => onChange({ ...action, type: event.target.value })}>
            <option value="Gym">Gym</option>
            <option value="Running">Running</option>
            <option value="Cycling">Cycling</option>
            <option value="Walking">Walking</option>
            <option value="Yoga">Yoga</option>
            <option value="Sports">Sports</option>
          </Select>
        </DraftField>
        <DraftField id={`${formId}-duration`} label="Workout duration minutes">
          <Input id={`${formId}-duration`} type="number" value={action.duration_minutes || 0} onChange={(event) => onChange({ ...action, duration_minutes: Number(event.target.value || 0) })} placeholder="Minutes" />
        </DraftField>
        <DraftField id={`${formId}-calories`} label="Workout calories burned">
          <Input id={`${formId}-calories`} type="number" value={action.calories_burned || 0} onChange={(event) => onChange({ ...action, calories_burned: Number(event.target.value || 0) })} placeholder="Calories" />
        </DraftField>
        <DraftField id={`${formId}-steps`} label="Workout steps">
          <Input id={`${formId}-steps`} type="number" value={action.steps || 0} onChange={(event) => onChange({ ...action, steps: Number(event.target.value || 0) })} placeholder="Steps" />
        </DraftField>
        <DraftField id={`${formId}-note`} label="Workout note">
          <Input id={`${formId}-note`} value={action.note || ''} onChange={(event) => onChange({ ...action, note: event.target.value })} placeholder="Optional note" />
        </DraftField>
      </div>
    )
  }

  if (action.kind === 'expense') {
    return (
      <div className="grid gap-3 md:grid-cols-2">
        <DraftField id={`${formId}-amount`} label="Transaction amount">
          <Input id={`${formId}-amount`} type="number" step="0.01" value={action.amount || 0} onChange={(event) => onChange({ ...action, amount: Number(event.target.value || 0) })} placeholder="Amount" />
        </DraftField>
        <DraftField id={`${formId}-date`} label="Transaction date">
          <Input id={`${formId}-date`} value={action.date || ''} onChange={(event) => onChange({ ...action, date: event.target.value })} placeholder="YYYY-MM-DD" />
        </DraftField>
        <DraftField id={`${formId}-category`} label="Transaction category">
          <Input id={`${formId}-category`} value={action.category_name || action.category_hint || ''} onChange={(event) => onChange({ ...action, category_name: event.target.value })} placeholder="Category" />
        </DraftField>
        <DraftField id={`${formId}-kind`} label="Transaction kind">
          <Select id={`${formId}-kind`} value={action.category_kind || 'expense'} onChange={(event) => onChange({ ...action, category_kind: event.target.value })}>
            <option value="expense">Expense</option>
            <option value="income">Income</option>
          </Select>
        </DraftField>
        <DraftField id={`${formId}-repeat-rule`} label="Transaction repeat rule">
          <Input id={`${formId}-repeat-rule`} value={action.recurrence_rule || ''} onChange={(event) => onChange({ ...action, recurrence_rule: event.target.value || null })} placeholder={RECURRENCE_PLACEHOLDER} />
        </DraftField>
        <DraftField id={`${formId}-note`} label="Transaction note" className="md:col-span-2">
          <Textarea id={`${formId}-note`} value={action.note || ''} onChange={(event) => onChange({ ...action, note: event.target.value })} placeholder="Optional note" />
        </DraftField>
      </div>
    )
  }

  if (action.kind === 'budget') {
    return (
      <div className="grid gap-3 md:grid-cols-3">
        <DraftField id={`${formId}-category`} label="Budget category">
          <Input id={`${formId}-category`} value={action.category_name || ''} onChange={(event) => onChange({ ...action, category_name: event.target.value })} placeholder="Category" />
        </DraftField>
        <DraftField id={`${formId}-amount`} label="Budget amount">
          <Input id={`${formId}-amount`} type="number" step="0.01" value={action.amount || 0} onChange={(event) => onChange({ ...action, amount: Number(event.target.value || 0) })} placeholder="Amount" />
        </DraftField>
        <DraftField id={`${formId}-month`} label="Budget month">
          <Input id={`${formId}-month`} value={action.month || ''} onChange={(event) => onChange({ ...action, month: event.target.value || undefined })} placeholder="YYYY-MM" />
        </DraftField>
      </div>
    )
  }

  if (action.kind === 'meal') {
    return (
      <div className="grid gap-3 md:grid-cols-2">
        <DraftField id={`${formId}-date`} label="Meal date">
          <Input id={`${formId}-date`} value={action.date || ''} onChange={(event) => onChange({ ...action, date: event.target.value })} placeholder="YYYY-MM-DD" />
        </DraftField>
        <DraftField id={`${formId}-type`} label="Meal type">
          <Select id={`${formId}-type`} value={action.type || 'dinner'} onChange={(event) => onChange({ ...action, type: event.target.value })}>
            <option value="breakfast">Breakfast</option>
            <option value="lunch">Lunch</option>
            <option value="dinner">Dinner</option>
            <option value="snack">Snack</option>
          </Select>
        </DraftField>
        <DraftField id={`${formId}-note`} label="Meal note" className="md:col-span-2">
          <Textarea id={`${formId}-note`} value={action.note || ''} onChange={(event) => onChange({ ...action, note: event.target.value })} placeholder="Meal plan details" />
        </DraftField>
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
  const pendingRowRefs = useRef(new Map())

  const openWithSeed = useOptionalDeskChatContext()?.openWithSeed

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

  const openSelectedDraftInDeskChat = () => {
    if (!openWithSeed || !selectedIngestion) return
    openWithSeed({
      ref: {
        module: 'inbox',
        id: selectedIngestion.id,
        title: 'Capture draft',
        raw: selectedIngestion,
      },
      prompt: `Help me review this capture: ${selectedIngestion.raw_text || 'Untitled capture'}`,
    })
  }

  const selectByIndex = useCallback((nextIndex, { focus = false } = {}) => {
    const next = pending[nextIndex]
    if (!next) return
    setSelectedId(next.id)
    if (focus) {
      window.requestAnimationFrame(() => {
        pendingRowRefs.current.get(String(next.id))?.focus()
      })
    }
  }, [pending])

  const handleApply = useCallback(async (ingestionId) => {
    try {
      setBusyId(ingestionId)
      await confirmIngestion(ingestionId)
      toast.success('Capture applied')
    } catch (error) {
      toast.error('Apply failed', applyErrorMessage(error))
    } finally {
      setBusyId(null)
    }
  }, [confirmIngestion, toast])

  const handleReject = useCallback(async (ingestionId) => {
    try {
      setBusyId(ingestionId)
      await cancelIngestion(ingestionId)
      toast.success('Capture rejected')
    } catch (error) {
      toast.error('Reject failed', error.message)
    } finally {
      setBusyId(null)
    }
  }, [cancelIngestion, toast])

  const handleInboxShortcut = useCallback((event) => {
    if (editingIngestion) return
    if (event.target instanceof HTMLElement && event.target.closest('input, textarea, select, [contenteditable="true"]')) return
    const key = event.key.toLowerCase()

    if (key === 'j') {
      event.preventDefault()
      selectByIndex(Math.min(selectedIndex + 1, Math.max(pending.length - 1, 0)), { focus: true })
    }
    if (key === 'k') {
      event.preventDefault()
      selectByIndex(Math.max(selectedIndex - 1, 0), { focus: true })
    }
    if ((key === 'a' || key === 'c') && selectedIngestion) {
      event.preventDefault()
      handleApply(selectedIngestion.id)
    }
    if ((key === 'r' || key === 'x') && selectedIngestion) {
      event.preventDefault()
      handleReject(selectedIngestion.id)
    }
    if (key === 'e' && selectedIngestion) {
      event.preventDefault()
      openEditor(selectedIngestion)
    }
  }, [editingIngestion, handleApply, handleReject, pending.length, selectByIndex, selectedIndex, selectedIngestion])

  useEffect(() => {
    if (!pending.length) {
      setSelectedId(null)
      return
    }
    if (!selectedIngestion) setSelectedId(pending[0].id)
  }, [pending, selectedIngestion])

  useEffect(() => {
    const handler = (event) => {
      if (event.target instanceof HTMLElement && event.target.closest('input, textarea, select, button, [contenteditable="true"]')) return
      handleInboxShortcut(event)
    }

    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [handleInboxShortcut])

  if (isLoading) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center" role="status" aria-live="polite">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" aria-hidden="true" />
        <span className="sr-only">Loading inbox captures…</span>
      </div>
    )
  }

  return (
    <div className="flex min-h-screen flex-col bg-surface text-foreground">
      <header className="border-b border-border/70 bg-surface">
        <div className="flex flex-wrap items-center gap-3 px-4 py-3 md:px-6">
          <span className="yd-eyebrow">Inbox · review</span>
          <div className="flex flex-wrap gap-1">
            <YDPill tone="sage">all {pending.length}</YDPill>
            <YDPill>sources · {sourceLabel}</YDPill>
            <YDPill tone={sourceBreakdown.telegram ? 'warm' : 'neutral'}>telegram {sourceBreakdown.telegram || 0}</YDPill>
          </div>
          <span className="ml-auto" />
          <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
            queue <span className="font-data text-foreground">{hasItems ? 'active' : 'clear'}</span>
            <span className="h-1 w-1 rounded-full bg-primary" aria-hidden="true" />
          </span>
          <Button variant="outline" size="sm" onClick={() => fetchInbox()}>
            <RefreshCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Refresh
          </Button>
        </div>

        <div className="flex flex-col gap-3 px-4 pb-4 md:flex-row md:items-end md:px-6">
          <div className="min-w-0 flex-1">
            <h1 className="yd-display-xl font-normal leading-none">Inbox</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              <span className="font-data text-foreground">{pending.length}</span> drafts waiting · review before they touch the workspace
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1"><YDKbd>J</YDKbd><YDKbd>K</YDKbd> nav</span>
            <span className="inline-flex items-center gap-1"><YDKbd>E</YDKbd> edit</span>
            <span className="inline-flex items-center gap-1"><YDKbd>C</YDKbd> confirm</span>
            <span className="inline-flex items-center gap-1"><YDKbd>X</YDKbd> discard</span>
          </div>
        </div>
      </header>

      {!hasItems ? (
        <section className="m-4 rounded-md border border-border/70 bg-surface-muted p-5 md:m-6">
          <h2 className="text-sm font-semibold text-foreground">No pending or recent captures.</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            Structured drafts from connected capture flows will land here with Confirm, Discard, and Edit controls.
          </p>
        </section>
      ) : null}

      {pending.length ? (
        <div className="grid min-h-[620px] flex-1 border-t border-border/70 lg:grid-cols-[420px_minmax(0,1fr)]">
          <section className="flex min-h-0 flex-col border-r border-border/70 bg-surface">
            <div className="px-5 py-4">
              <YDSectionTitle eyebrow="pending" title="Newest first" action={<span>{pending.length}</span>} />
            </div>
            <div className="min-h-0 flex-1 overflow-auto">
              {pending.map((ingestion) => (
                <ListRow
                  key={ingestion.id}
                  selected={String(selectedIngestion?.id) === String(ingestion.id)}
                  ref={(node) => {
                    const id = String(ingestion.id)
                    if (node) pendingRowRefs.current.set(id, node)
                    else pendingRowRefs.current.delete(id)
                  }}
                  onKeyDown={handleInboxShortcut}
                  onClick={() => setSelectedId(ingestion.id)}
                  title={ingestion.raw_text || 'Pending capture'}
                  subtitle={`${ingestion.provider} · ${formatDateTime(ingestion.created_at)}`}
                  meta={`${ingestion.draft_actions?.length || 0} draft action${ingestion.draft_actions?.length === 1 ? '' : 's'}`}
                  className="px-5 py-3"
                  titleClassName="text-xs"
                  subtitleClassName="text-xs"
                  trailing={openWithSeed ? (
                    <span
                      className="flex h-8 w-8 items-center justify-center rounded-full text-primary"
                      aria-hidden="true"
                    >
                      <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                  ) : null}
                />
              ))}
            </div>

            {recent.length ? (
              <div className="border-t border-border/70 px-5 py-4">
                <YDSectionTitle eyebrow="processed · today" title="Recent activity" />
                {recent.slice(0, 4).map((ingestion) => (
                  <ListRow
                    key={ingestion.id}
                    title={ingestion.raw_text}
                    subtitle={`${ingestion.status} · ${formatDateTime(ingestion.created_at)}`}
                    meta={`${ingestion.draft_actions?.length || 0} action${ingestion.draft_actions?.length === 1 ? '' : 's'}`}
                    className="px-0 py-2"
                  />
                ))}
              </div>
            ) : null}
          </section>

          <section className="min-h-0 overflow-auto bg-surface px-6 py-5">
            {selectedIngestion ? (
              <div className="max-w-3xl space-y-5">
                <div>
                  <div className="mb-2 flex items-center gap-2">
                    <Sparkles className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                    <span className="yd-eyebrow">from {(selectedIngestion.provider || 'inbox').toUpperCase()} · {formatDateTime(selectedIngestion.created_at)}</span>
                    <span className="ml-auto" />
                    <YDPill>review required</YDPill>
                  </div>
                  <div className="rounded-r-md border-l-2 border-primary/40 bg-surface-muted px-4 py-3 font-display text-lg italic leading-7 text-foreground">
                    “<span>{selectedIngestion.raw_text}</span>”
                  </div>
                </div>

                <div>
                  <YDSectionTitle eyebrow="will create · draft" title="Proposed actions" />
                  <div className="space-y-2">
                    {(selectedIngestion.draft_actions || []).map((action, index) => (
                      <ListRow
                        key={`${selectedIngestion.id}-${index}`}
                        title={formatActionSummary(action)}
                        className="rounded-md border border-border/70 bg-surface px-3 py-3"
                        trailing={<Badge tone="neutral">{action.kind}</Badge>}
                      />
                    ))}
                  </div>
                </div>

                <div>
                  <YDSectionTitle eyebrow="reasoning · 3 steps" title="Trust layer" />
                  <div className="space-y-2 text-xs">
                    {['Matched the source text to a structured draft', 'Kept the action pending until confirmation', 'Will update workspace records only after approval'].map((text, index) => (
                      <div key={text} className="flex items-center gap-2">
                        <span className="flex h-4 w-4 items-center justify-center rounded border border-border bg-surface-muted font-data text-xs text-muted-foreground">{index + 1}</span>
                        <span className="text-foreground">{text}</span>
                        <span className="ml-auto yd-meta">{index === 0 ? 'parse' : index === 1 ? 'local' : 'safe'}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 border-t border-border pt-4">
                  {openWithSeed && (
                    <Button
                      variant="outline"
                      onClick={() => openWithSeed({
                        ref: { module: 'inbox', id: selectedIngestion.id, title: selectedIngestion.raw_text || 'Pending capture', raw: selectedIngestion },
                        prompt: `About capture "${selectedIngestion.raw_text || 'Pending capture'}": `,
                      })}
                    >
                      <Sparkles className="h-4 w-4 text-primary" aria-hidden="true" />
                      Ask about this
                    </Button>
                  )}
                  <Button variant="outline" onClick={() => openEditor(selectedIngestion)}>
                    <Pencil className="h-4 w-4" aria-hidden="true" />
                    Edit <YDKbd>E</YDKbd>
                  </Button>
                  <Button
                    variant="outline"
                    className="text-destructive hover:text-destructive"
                    onClick={() => handleReject(selectedIngestion.id)}
                    disabled={busyId === selectedIngestion.id}
                  >
                    <XCircle className="h-4 w-4" aria-hidden="true" />
                    Discard <YDKbd>X</YDKbd>
                  </Button>
                  <Button onClick={() => handleApply(selectedIngestion.id)} disabled={busyId === selectedIngestion.id}>
                    {busyId === selectedIngestion.id ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <CheckCircle2 className="h-4 w-4" aria-hidden="true" />}
                    Confirm <YDKbd className="border-white/20 bg-white/15 text-primary-foreground">C</YDKbd>
                  </Button>
                  <span className="ml-auto text-xs text-muted-foreground">Nothing is touched until you confirm.</span>
                </div>
              </div>
            ) : null}
          </section>
        </div>
      ) : null}

      {!pending.length && recent.length ? (
        <section className="m-4 rounded-md border border-border/70 bg-surface md:m-6">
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

      <div className="border-t border-border/70 bg-surface px-4 py-3 md:px-6">
        <YDAskBar
          placeholder="Ask Desk Chat about this draft…"
          onClick={openWithSeed && selectedIngestion ? openSelectedDraftInDeskChat : undefined}
        />
      </div>

      <Dialog open={Boolean(editingIngestion)} onOpenChange={(open) => !open && setEditingIngestion(null)}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>Edit capture</DialogTitle>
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
                  formId={`inbox-draft-action-${index}`}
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
              Save changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
