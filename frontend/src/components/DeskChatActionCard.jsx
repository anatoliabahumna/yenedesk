import { useState } from 'react'
import { Check, X, Pencil, Save, ChevronDown, ChevronUp } from 'lucide-react'
import { useInboxData } from '@/hooks/useInboxData'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
import { Surface } from '@/components/ui/surface'
import { FieldLabel } from '@/components/ui/field-label'

const RECURRENCE_PLACEHOLDER = 'monthly:1@09:00 or weekdays@08:30'

function ActionField({ id, label, children, className = '' }) {
  return (
    <div className={`space-y-1.5 ${className}`}>
      <FieldLabel htmlFor={id} className="block">{label}</FieldLabel>
      {children}
    </div>
  )
}

function actionErrorMessage(error) {
  return (
    error?.data?.ingestion?.error_message ||
    error?.details?.[0]?.message ||
    error?.message ||
    'Try again after reviewing the draft action.'
  )
}

function formatActionTitle(action) {
  if (action.kind === 'note' || action.kind === 'journal') {
    return `${action.kind === 'journal' ? 'Journal' : 'Note'}: ${action.title || 'Untitled'}`
  }
  if (action.kind === 'reminder') {
    return `Reminder: ${action.content || 'Untitled'}`
  }
  if (action.kind === 'task') {
    return `${action.type === 'focus' ? 'Focus Task' : 'Task'}: ${action.content || 'Untitled'}`
  }
  if (action.kind === 'workout') {
    return `Workout: ${action.type || 'Gym'} on ${action.date || 'Today'}`
  }
  if (action.kind === 'expense') {
    return `${action.category_kind === 'income' ? 'Income' : 'Expense'}: $${action.amount || 0} (${action.category_name || action.category_hint || 'General'})`
  }
  if (action.kind === 'budget') {
    return `Budget: $${action.amount || 0} for ${action.category_name || 'General'}`
  }
  if (action.kind === 'meal') {
    return `Meal: ${action.type || 'Dinner'} on ${action.date || 'Today'}`
  }
  return String(action.kind || 'Action')
}

function ActionForm({ action, onChange, formId }) {
  if (action.kind === 'note' || action.kind === 'journal') {
    return (
      <div className="space-y-2.5 pt-2">
        <ActionField id={`${formId}-title`} label="Draft title">
          <Input
            id={`${formId}-title`}
            size="sm"
            value={action.title || ''}
            onChange={(e) => onChange({ ...action, title: e.target.value })}
            placeholder="Title"
          />
        </ActionField>
        <ActionField id={`${formId}-content`} label="Draft content">
          <Textarea
            id={`${formId}-content`}
            className="min-h-20 text-xs"
            value={action.content || ''}
            onChange={(e) => onChange({ ...action, content: e.target.value })}
            placeholder="Note content"
          />
        </ActionField>
        <ActionField id={`${formId}-tags`} label="Draft tags">
          <Input
            id={`${formId}-tags`}
            size="sm"
            value={(action.tags || []).join(', ')}
            onChange={(e) =>
              onChange({
                ...action,
                tags: e.target.value
                  .split(',')
                  .map((tag) => tag.trim())
                  .filter(Boolean),
              })
            }
            placeholder="Tags separated by comma"
          />
        </ActionField>
      </div>
    )
  }

  if (action.kind === 'reminder') {
    return (
      <div className="space-y-2.5 pt-2">
        <ActionField id={`${formId}-content`} label="Reminder text">
          <Input
            id={`${formId}-content`}
            size="sm"
            value={action.content || ''}
            onChange={(e) => onChange({ ...action, content: e.target.value })}
            placeholder="Reminder text"
          />
        </ActionField>
        <ActionField id={`${formId}-due-date`} label="Reminder due date">
          <Input
            id={`${formId}-due-date`}
            size="sm"
            value={action.due_date || ''}
            onChange={(e) => onChange({ ...action, due_date: e.target.value || null })}
            placeholder="YYYY-MM-DD or ISO datetime"
          />
        </ActionField>
        <ActionField id={`${formId}-repeat-rule`} label="Reminder repeat rule">
          <Input
            id={`${formId}-repeat-rule`}
            size="sm"
            value={action.recurrence_rule || ''}
            onChange={(e) => onChange({ ...action, recurrence_rule: e.target.value || null })}
            placeholder={RECURRENCE_PLACEHOLDER}
          />
        </ActionField>
        <ActionField id={`${formId}-subtasks`} label="Reminder subtasks">
          <Textarea
            id={`${formId}-subtasks`}
            className="min-h-16 text-xs"
            value={(action.subtasks || []).join('\n')}
            onChange={(e) =>
              onChange({
                ...action,
                subtasks: e.target.value
                  .split('\n')
                  .map((item) => item.trim())
                  .filter(Boolean),
              })
            }
            placeholder="One subtask per line"
          />
        </ActionField>
      </div>
    )
  }

  if (action.kind === 'task') {
    return (
      <div className="space-y-2.5 pt-2">
        <ActionField id={`${formId}-content`} label="Task text">
          <Input
            id={`${formId}-content`}
            size="sm"
            value={action.content || ''}
            onChange={(e) => onChange({ ...action, content: e.target.value })}
            placeholder="Task content"
          />
        </ActionField>
        <div className="grid grid-cols-2 gap-2">
          <ActionField id={`${formId}-type`} label="Task type">
            <Select
              id={`${formId}-type`}
              size="sm"
              value={action.type || 'general'}
              onChange={(e) => onChange({ ...action, type: e.target.value })}
            >
              <option value="general">General</option>
              <option value="focus">Focus</option>
            </Select>
          </ActionField>
          <ActionField id={`${formId}-due-date`} label="Task due date">
            <Input
              id={`${formId}-due-date`}
              size="sm"
              value={action.due_date || ''}
              onChange={(e) => onChange({ ...action, due_date: e.target.value || null })}
              placeholder="YYYY-MM-DD"
            />
          </ActionField>
        </div>
        <ActionField id={`${formId}-repeat-rule`} label="Task repeat rule">
          <Input
            id={`${formId}-repeat-rule`}
            size="sm"
            value={action.recurrence_rule || ''}
            onChange={(e) => onChange({ ...action, recurrence_rule: e.target.value || null })}
            placeholder={RECURRENCE_PLACEHOLDER}
          />
        </ActionField>
        <ActionField id={`${formId}-subtasks`} label="Task subtasks">
          <Textarea
            id={`${formId}-subtasks`}
            className="min-h-16 text-xs"
            value={(action.subtasks || []).join('\n')}
            onChange={(e) =>
              onChange({
                ...action,
                subtasks: e.target.value
                  .split('\n')
                  .map((item) => item.trim())
                  .filter(Boolean),
              })
            }
            placeholder="One subtask per line"
          />
        </ActionField>
      </div>
    )
  }

  if (action.kind === 'workout') {
    return (
      <div className="grid grid-cols-2 gap-2.5 pt-2 text-xs">
        <ActionField id={`${formId}-date`} label="Workout date">
          <Input
            id={`${formId}-date`}
            size="sm"
            value={action.date || ''}
            onChange={(e) => onChange({ ...action, date: e.target.value })}
            placeholder="YYYY-MM-DD"
          />
        </ActionField>
        <ActionField id={`${formId}-type`} label="Workout type">
          <Select
            id={`${formId}-type`}
            size="sm"
            value={action.type || 'Gym'}
            onChange={(e) => onChange({ ...action, type: e.target.value })}
          >
            <option value="Gym">Gym</option>
            <option value="Running">Running</option>
            <option value="Cycling">Cycling</option>
            <option value="Walking">Walking</option>
            <option value="Yoga">Yoga</option>
            <option value="Sports">Sports</option>
          </Select>
        </ActionField>
        <ActionField id={`${formId}-duration`} label="Workout duration minutes">
          <Input
            id={`${formId}-duration`}
            size="sm"
            type="number"
            value={action.duration_minutes || 0}
            onChange={(e) => onChange({ ...action, duration_minutes: Number(e.target.value || 0) })}
            placeholder="Minutes"
          />
        </ActionField>
        <ActionField id={`${formId}-calories`} label="Workout calories burned">
          <Input
            id={`${formId}-calories`}
            size="sm"
            type="number"
            value={action.calories_burned || 0}
            onChange={(e) => onChange({ ...action, calories_burned: Number(e.target.value || 0) })}
            placeholder="Calories"
          />
        </ActionField>
        <ActionField id={`${formId}-steps`} label="Workout steps" className="col-span-2">
          <Input
            id={`${formId}-steps`}
            size="sm"
            type="number"
            value={action.steps || 0}
            onChange={(e) => onChange({ ...action, steps: Number(e.target.value || 0) })}
            placeholder="Steps"
          />
        </ActionField>
        <ActionField id={`${formId}-note`} label="Workout note" className="col-span-2">
          <Input
            id={`${formId}-note`}
            size="sm"
            value={action.note || ''}
            onChange={(e) => onChange({ ...action, note: e.target.value })}
            placeholder="Optional notes"
          />
        </ActionField>
      </div>
    )
  }

  if (action.kind === 'expense') {
    return (
      <div className="space-y-2.5 pt-2">
        <div className="grid grid-cols-2 gap-2">
          <ActionField id={`${formId}-amount`} label="Transaction amount">
            <Input
              id={`${formId}-amount`}
              size="sm"
              type="number"
              step="0.01"
              value={action.amount || 0}
              onChange={(e) => onChange({ ...action, amount: Number(e.target.value || 0) })}
              placeholder="Amount"
            />
          </ActionField>
          <ActionField id={`${formId}-date`} label="Transaction date">
            <Input
              id={`${formId}-date`}
              size="sm"
              value={action.date || ''}
              onChange={(e) => onChange({ ...action, date: e.target.value })}
              placeholder="YYYY-MM-DD"
            />
          </ActionField>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <ActionField id={`${formId}-category`} label="Transaction category">
            <Input
              id={`${formId}-category`}
              size="sm"
              value={action.category_name || action.category_hint || ''}
              onChange={(e) => onChange({ ...action, category_name: e.target.value })}
              placeholder="Category"
            />
          </ActionField>
          <ActionField id={`${formId}-kind`} label="Transaction kind">
            <Select
              id={`${formId}-kind`}
              size="sm"
              value={action.category_kind || 'expense'}
              onChange={(e) => onChange({ ...action, category_kind: e.target.value })}
            >
              <option value="expense">Expense</option>
              <option value="income">Income</option>
            </Select>
          </ActionField>
        </div>
        <ActionField id={`${formId}-repeat-rule`} label="Transaction repeat rule">
          <Input
            id={`${formId}-repeat-rule`}
            size="sm"
            value={action.recurrence_rule || ''}
            onChange={(e) => onChange({ ...action, recurrence_rule: e.target.value || null })}
            placeholder={RECURRENCE_PLACEHOLDER}
          />
        </ActionField>
        <ActionField id={`${formId}-note`} label="Transaction note">
          <Textarea
            id={`${formId}-note`}
            className="min-h-16 text-xs"
            value={action.note || ''}
            onChange={(e) => onChange({ ...action, note: e.target.value })}
            placeholder="Optional notes"
          />
        </ActionField>
      </div>
    )
  }

  if (action.kind === 'budget') {
    return (
      <div className="grid grid-cols-3 gap-2 pt-2">
        <ActionField id={`${formId}-category`} label="Budget category">
          <Input
            id={`${formId}-category`}
            size="sm"
            value={action.category_name || ''}
            onChange={(e) => onChange({ ...action, category_name: e.target.value })}
            placeholder="Category"
          />
        </ActionField>
        <ActionField id={`${formId}-amount`} label="Budget amount">
          <Input
            id={`${formId}-amount`}
            size="sm"
            type="number"
            step="0.01"
            value={action.amount || 0}
            onChange={(e) => onChange({ ...action, amount: Number(e.target.value || 0) })}
            placeholder="Amount"
          />
        </ActionField>
        <ActionField id={`${formId}-month`} label="Budget month">
          <Input
            id={`${formId}-month`}
            size="sm"
            value={action.month || ''}
            onChange={(e) => onChange({ ...action, month: e.target.value || undefined })}
            placeholder="YYYY-MM"
          />
        </ActionField>
      </div>
    )
  }

  if (action.kind === 'meal') {
    return (
      <div className="space-y-2.5 pt-2">
        <div className="grid grid-cols-2 gap-2">
          <ActionField id={`${formId}-date`} label="Meal date">
            <Input
              id={`${formId}-date`}
              size="sm"
              value={action.date || ''}
              onChange={(e) => onChange({ ...action, date: e.target.value })}
              placeholder="YYYY-MM-DD"
            />
          </ActionField>
          <ActionField id={`${formId}-type`} label="Meal type">
            <Select
              id={`${formId}-type`}
              size="sm"
              value={action.type || 'dinner'}
              onChange={(e) => onChange({ ...action, type: e.target.value })}
            >
              <option value="breakfast">Breakfast</option>
              <option value="lunch">Lunch</option>
              <option value="dinner">Dinner</option>
              <option value="snack">Snack</option>
            </Select>
          </ActionField>
        </div>
        <ActionField id={`${formId}-note`} label="Meal note">
          <Textarea
            id={`${formId}-note`}
            className="min-h-16 text-xs"
            value={action.note || ''}
            onChange={(e) => onChange({ ...action, note: e.target.value })}
            placeholder="Meal plan details"
          />
        </ActionField>
      </div>
    )
  }

  return null
}

export function DeskChatActionCard({ ingestionId, initialActions = [] }) {
  const { confirmIngestion, cancelIngestion, updateIngestion } = useInboxData()
  const [actions, setActions] = useState(JSON.parse(JSON.stringify(initialActions)))
  const [expandedIndex, setExpandedIndex] = useState(0)
  const [status, setStatus] = useState('pending') // 'pending', 'applied', 'cancelled', 'busy'
  const [isEditing, setIsEditing] = useState(false)
  const [actionError, setActionError] = useState('')

  const handleActionChange = (index, updatedAction) => {
    setActionError('')
    setActions((prev) => prev.map((act, i) => (i === index ? updatedAction : act)))
  }

  const handleSaveEdits = async () => {
    try {
      setActionError('')
      setStatus('busy')
      await updateIngestion(ingestionId, actions)
      setIsEditing(false)
      setStatus('pending')
    } catch (e) {
      console.error('Failed to update actions', e)
      setActionError(actionErrorMessage(e))
      setStatus('pending')
    }
  }

  const handleCommit = async () => {
    try {
      setActionError('')
      setStatus('busy')
      // If we modified fields but did not save them explicitly yet, commit them first
      if (isEditing) {
        await updateIngestion(ingestionId, actions)
      }
      await confirmIngestion(ingestionId)
      setStatus('applied')
    } catch (e) {
      console.error('Commit failed', e)
      setActionError(actionErrorMessage(e))
      setStatus('pending')
    }
  }

  const handleCancel = async () => {
    try {
      setActionError('')
      setStatus('busy')
      await cancelIngestion(ingestionId)
      setStatus('cancelled')
    } catch (e) {
      console.error('Dismissal failed', e)
      setActionError(actionErrorMessage(e))
      setStatus('pending')
    }
  }

  if (status === 'applied') {
    return (
      <Surface className="mt-3 overflow-hidden border-emerald-500/20 bg-emerald-500/5 p-3 text-xs text-emerald-600 dark:text-emerald-400">
        <div className="flex items-center gap-2">
          <Check className="h-4 w-4 shrink-0 text-emerald-500" aria-hidden="true" />
          <span>Workspace items added successfully!</span>
        </div>
      </Surface>
    )
  }

  if (status === 'cancelled') {
    return (
      <Surface className="mt-3 overflow-hidden border-rose-500/20 bg-rose-500/5 p-3 text-xs text-rose-500">
        <div className="flex items-center gap-2">
          <X className="h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
          <span>Draft actions dismissed.</span>
        </div>
      </Surface>
    )
  }

  return (
    <Surface variant="raised" className="mt-3 overflow-hidden border-border/80 bg-background/50 text-xs backdrop-blur-sm">
      <div className="border-b border-border/50 bg-muted/40 px-3 py-2 flex items-center justify-between">
        <span className="font-semibold text-foreground tracking-tight">Staged draft actions ({actions.length})</span>
        <div className="flex gap-1.5">
          {isEditing ? (
            <Button
              variant="outline"
              size="xs"
              onClick={handleSaveEdits}
              disabled={status === 'busy'}
              className="h-6 gap-1 border-emerald-500/20 bg-emerald-500/5 text-emerald-600 hover:bg-emerald-500/10 hover:text-emerald-500 dark:text-emerald-400"
            >
              <Save className="h-3 w-3" aria-hidden="true" />
              Save
            </Button>
          ) : (
            <Button
              variant="ghost"
              size="xs"
              onClick={() => {
                setActionError('')
                setIsEditing(true)
              }}
              disabled={status === 'busy'}
              className="h-6 gap-1 hover:bg-muted"
            >
              <Pencil className="h-3 w-3" aria-hidden="true" />
              Edit
            </Button>
          )}
        </div>
      </div>

      {actionError ? (
        <div className="border-b border-rose-500/20 bg-rose-500/10 px-3 py-2 text-xs text-rose-600 dark:text-rose-300" role="alert">
          {actionError}
        </div>
      ) : null}

      <div className="divide-y divide-border/40 max-h-60 overflow-y-auto px-2 py-1">
        {actions.map((action, idx) => {
          const isExpanded = expandedIndex === idx
          return (
            <div key={idx} className="py-2 px-1">
              <button
                type="button"
                className="flex min-h-8 w-full items-center justify-between rounded-md px-2 text-left font-medium text-foreground/80 transition-colors hover:bg-muted/50 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1"
                onClick={() => setExpandedIndex(isExpanded ? -1 : idx)}
                aria-expanded={isExpanded}
                aria-label={`${isExpanded ? 'Collapse' : 'Expand'} ${formatActionTitle(action)}`}
              >
                <span className="truncate max-w-[85%]">{formatActionTitle(action)}</span>
                {isExpanded ? (
                  <ChevronUp className="h-3.5 w-3.5 opacity-60" aria-hidden="true" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5 opacity-60" aria-hidden="true" />
                )}
              </button>

              {isExpanded && (
                <div className="mt-1 pb-1">
                  {isEditing ? (
                    <ActionForm
                      action={action}
                      onChange={(updated) => handleActionChange(idx, updated)}
                      formId={`desk-chat-action-${ingestionId ?? 'draft'}-${idx}`}
                    />
                  ) : (
                    <div className="bg-muted/30 border border-border/30 rounded p-2 text-muted-foreground mt-1.5 space-y-1 select-text">
                      {Object.entries(action)
                        .filter(([k]) => !['kind', 'id', 'subtask_count', 'completed_subtask_count'].includes(k))
                        .map(([key, val]) => (
                          <div key={key} className="flex gap-2">
                            <span className="font-semibold text-foreground/75 w-1/4 shrink-0 capitalize">{key.replace('_', ' ')}:</span>
                            <span className="truncate">
                              {Array.isArray(val) ? val.join(', ') : String(val ?? '—')}
                            </span>
                          </div>
                        ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )
        })}
      </div>

      <div className="border-t border-border/50 bg-muted/40 p-2 flex items-center justify-end gap-1.5">
        <Button
          variant="outline"
          size="xs"
          disabled={status === 'busy'}
          onClick={handleCancel}
          className="border-rose-500/20 text-rose-500 hover:bg-rose-500/10 h-7"
        >
          <X className="h-3 w-3 mr-1" aria-hidden="true" />
          Dismiss
        </Button>
        <Button
          variant="default"
          size="xs"
          disabled={status === 'busy'}
          onClick={handleCommit}
          className="bg-emerald-600 text-white hover:bg-emerald-500 dark:bg-emerald-500 dark:hover:bg-emerald-400 h-7"
        >
          <Check className="h-3 w-3 mr-1" aria-hidden="true" />
          Apply to workspace
        </Button>
      </div>
    </Surface>
  )
}
