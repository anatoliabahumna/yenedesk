import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { Activity, Edit, Flame, Loader2, Plus, Timer, Trash2 } from 'lucide-react'
import { DeleteConfirmDialog } from '@/components/app/DeleteConfirmDialog'
import { Masthead } from '@/components/app/Masthead'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { ListRow } from '@/components/ui/list-row'
import { Skeleton } from '@/components/ui/skeleton'
import { Surface } from '@/components/ui/surface'
import { DateGroupHeader, TableShell } from '@/components/ui/table'
import { Textarea } from '@/components/ui/textarea'
import { Select } from '@/components/ui/select'
import { useToast } from '@/components/ui/use-toast'
import { StatStrip } from '@/components/app/StatStrip'
import { formatNumber, formatShortDate, formatRelativeDate, formatWeekLabel } from '@/lib/formatters'
import { getLocalDateString } from '@/lib/dates'
import { useFitnessData } from '@/hooks/useFitnessData'

const getActivityTone = (type) => {
  switch (type?.toLowerCase()) {
    case 'gym':
    case 'running':
      return 'accent'
    case 'cycling':
    case 'walking':
      return 'success'
    case 'sports':
      return 'warning'
    default:
      return 'neutral'
  }
}

function getWeekKey(dateStr) {
  const d = new Date(`${dateStr}T12:00:00`)
  const day = d.getDay()
  const monday = new Date(d)
  monday.setDate(d.getDate() - ((day + 6) % 7))
  return monday.toISOString().slice(0, 10)
}

function computeStreak(workouts) {
  if (!workouts.length) return 0
  const uniqueDates = [...new Set(workouts.map((w) => w.date))].sort().reverse()
  const today = getLocalDateString()
  let streak = 0
  let expected = new Date(`${today}T12:00:00`)

  for (const dateStr of uniqueDates) {
    const d = new Date(`${dateStr}T12:00:00`)
    const diff = Math.round((expected - d) / 86400000)
    if (diff === 0 || diff === 1) {
      streak++
      expected = new Date(d)
      expected.setDate(expected.getDate() - 1)
    } else {
      break
    }
  }
  return streak
}

const WEEK_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

function buildWeekBars(workouts) {
  const today = new Date()
  const monday = new Date(today)
  monday.setDate(today.getDate() - ((today.getDay() + 6) % 7))
  const bars = Array.from({ length: 7 }).map((_, index) => {
    const date = new Date(monday)
    date.setDate(monday.getDate() + index)
    const key = date.toISOString().slice(0, 10)
    const minutes = workouts
      .filter((workout) => workout.date === key)
      .reduce((sum, workout) => sum + Number(workout.duration_minutes || 0), 0)
    return { label: WEEK_LABELS[index], minutes }
  })
  const maxMinutes = Math.max(...bars.map((bar) => bar.minutes), 45)
  return bars.map((bar) => ({ ...bar, percent: bar.minutes > 0 ? Math.max(8, Math.round((bar.minutes / maxMinutes) * 100)) : 0 }))
}

function WeeklyBars({ bars }) {
  return (
    <div className="grid grid-cols-7 items-end gap-1.5" role="list" aria-label="Weekly workout bars">
      {bars.map((bar) => (
        <div key={bar.label} className="flex min-h-24 flex-col justify-end gap-1" role="listitem" aria-label={`${bar.label}: ${bar.minutes} minutes`}>
          <div className="flex h-16 items-end rounded-md bg-surface-sunken px-1">
            <div
              className={`w-full rounded-sm ${bar.minutes > 0 ? 'bg-[hsl(var(--m-fitness))]' : 'bg-border/70'}`}
              style={{ height: `${bar.percent}%` }}
              aria-hidden="true"
            />
          </div>
          <span className="text-center yd-eyebrow">{bar.label}</span>
        </div>
      ))}
    </div>
  )
}

export default function Fitness({ embedded = false } = {}) {
  const { toast } = useToast()
  const { workouts, isLoading, isError, error, saveWorkout, deleteWorkout } = useFitnessData(toast)
  const [isDialogOpen, setIsDialogOpen] = useState(false)
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false)
  const [currentWorkout, setCurrentWorkout] = useState(null)
  const [workoutToDelete, setWorkoutToDelete] = useState(null)
  const initialFormState = {
    date: getLocalDateString(),
    type: 'Gym',
    duration_minutes: '',
    calories_burned: '',
    steps: '',
    note: '',
  }
  const [formData, setFormData] = useState(initialFormState)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false)
  const [showUnsavedWarning, setShowUnsavedWarning] = useState(false)
  const [formErrors, setFormErrors] = useState({})
  const [highlightedWorkoutId, setHighlightedWorkoutId] = useState(null)
  const originalFormData = useRef(initialFormState)
  const highlightTimerRef = useRef(null)

  useEffect(() => () => window.clearTimeout(highlightTimerRef.current), [])

  const flashWorkoutHighlight = (id) => {
    window.clearTimeout(highlightTimerRef.current)
    setHighlightedWorkoutId(id)
    highlightTimerRef.current = window.setTimeout(() => {
      setHighlightedWorkoutId(null)
      highlightTimerRef.current = null
    }, 3000)
  }

  useEffect(() => {
    setHasUnsavedChanges(
      formData.date !== originalFormData.current.date ||
      formData.type !== originalFormData.current.type ||
      formData.duration_minutes !== originalFormData.current.duration_minutes ||
      formData.calories_burned !== originalFormData.current.calories_burned ||
      formData.steps !== originalFormData.current.steps ||
      formData.note !== originalFormData.current.note,
    )
  }, [formData])

  // Summary stats
  const stats = useMemo(() => {
    const now = new Date()
    const startOfWeek = new Date(now)
    startOfWeek.setDate(now.getDate() - ((now.getDay() + 6) % 7))
    const weekKey = startOfWeek.toISOString().slice(0, 10)

    const thisWeek = workouts.filter((w) => w.date >= weekKey)
    const totalDuration = thisWeek.reduce((sum, w) => sum + (Number(w.duration_minutes) || 0), 0)
    const lastWorkout = workouts[0]?.date
    const streak = computeStreak(workouts)

    return { thisWeekCount: thisWeek.length, totalDuration, lastWorkout, streak }
  }, [workouts])
  const weekBars = useMemo(() => buildWeekBars(workouts), [workouts])

  // Weekly grouping
  const weeklyGroups = useMemo(() => {
    const groups = {}
    workouts.forEach((w) => {
      const key = getWeekKey(w.date)
      if (!groups[key]) groups[key] = { label: formatWeekLabel(key), items: [], totalDuration: 0, totalCalories: 0 }
      groups[key].items.push(w)
      groups[key].totalDuration += Number(w.duration_minutes) || 0
      groups[key].totalCalories += Number(w.calories_burned) || 0
    })
    return Object.entries(groups).sort(([a], [b]) => b.localeCompare(a))
  }, [workouts])

  const validateForm = () => {
    const errors = {}
    if (!formData.date) errors.date = 'Date is required'
    if (formData.duration_minutes && formData.duration_minutes < 0) errors.duration = 'Cannot be negative'
    if (formData.calories_burned && formData.calories_burned < 0) errors.calories = 'Cannot be negative'
    if (formData.steps && formData.steps < 0) errors.steps = 'Cannot be negative'
    setFormErrors(errors)
    return Object.keys(errors).length === 0
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (!validateForm()) return
    setIsSubmitting(true)
    try {
      const savedWorkout = await saveWorkout(formData, currentWorkout)
      setIsDialogOpen(false)
      setFormData(initialFormState)
      setCurrentWorkout(null)
      setHasUnsavedChanges(false)
      setFormErrors({})
      toast.success(currentWorkout ? 'Workout updated' : 'Workout logged')
      if (!currentWorkout && savedWorkout.id) {
        flashWorkoutHighlight(savedWorkout.id)
      }
    } catch (error) {
      toast.error('Failed to save workout', error.message)
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleDelete = async () => {
    setIsDeleting(true)
    try {
      await deleteWorkout(workoutToDelete)
      setIsDeleteDialogOpen(false)
      setWorkoutToDelete(null)
    } catch (error) {
      toast.error('Failed to delete workout', error.message)
    } finally {
      setIsDeleting(false)
    }
  }

  const openNewDialog = () => {
    setCurrentWorkout(null)
    setFormData(initialFormState)
    originalFormData.current = initialFormState
    setHasUnsavedChanges(false)
    setFormErrors({})
    setIsDialogOpen(true)
  }

  const handleEdit = (workout) => {
    const nextForm = {
      date: workout.date,
      type: workout.type || 'Gym',
      duration_minutes: workout.duration_minutes || '',
      calories_burned: workout.calories_burned || '',
      steps: workout.steps || '',
      note: workout.note || '',
    }
    setCurrentWorkout(workout)
    setFormData(nextForm)
    originalFormData.current = nextForm
    setFormErrors({})
    setHasUnsavedChanges(false)
    setIsDialogOpen(true)
  }

  const handleDialogClose = (open) => {
    if (!open && hasUnsavedChanges) { setShowUnsavedWarning(true); return }
    setIsDialogOpen(open)
    if (!open) { setFormData(initialFormState); setCurrentWorkout(null); setFormErrors({}); setHasUnsavedChanges(false) }
  }

  if (isLoading) {
    return (
      <div className="space-y-6" role="status" aria-live="polite">
        <span className="sr-only">Loading fitness…</span>
        <Skeleton className="h-20 w-full" />
        <Skeleton className="h-10 w-full" />
        <Surface className="overflow-hidden">
          {[...Array(5)].map((_, i) => (
            <div key={i} className="flex h-14 items-center gap-4 border-b border-border/50 px-4 last:border-0">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-6 w-20 rounded-full" />
              <Skeleton className="h-4 w-16" />
            </div>
          ))}
        </Surface>
      </div>
    )
  }

  if (isError) {
    return (
      <Surface role="alert" className="space-y-2 p-5">
        <h2 className="text-sm font-semibold text-foreground">Fitness data failed to load</h2>
        <p className="text-sm text-muted-foreground">{error?.message || 'Check the backend and try again.'}</p>
      </Surface>
    )
  }

  const summaryItems = [
    { label: 'This Week', value: String(stats.thisWeekCount), sub: `session${stats.thisWeekCount !== 1 ? 's' : ''}` },
    { label: 'Duration', value: `${formatNumber(stats.totalDuration)}m`, sub: 'this week' },
    { label: 'Streak', value: `${stats.streak} day${stats.streak !== 1 ? 's' : ''}` },
    { label: 'Last Workout', value: stats.lastWorkout ? formatRelativeDate(stats.lastWorkout) : '—' },
  ]

  return (
    <div className="space-y-5">
      {embedded ? null : (
        <Masthead
          module="fitness"
          kicker="Training"
          title="Fitness"
          artifact={(
            <div className="w-full min-w-64 space-y-3 rounded-md border border-border bg-surface-muted/70 p-3 md:w-80">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="font-data text-2xl font-semibold text-foreground">{formatNumber(stats.totalDuration)}m</p>
                  <p className="text-xs uppercase text-muted-foreground">this week</p>
                </div>
                <div className="text-right">
                  <p className="font-data text-xs uppercase text-muted-foreground">last</p>
                  <p className="mt-1 text-sm text-foreground">{stats.lastWorkout ? formatRelativeDate(stats.lastWorkout) : 'none'}</p>
                </div>
              </div>
              <WeeklyBars bars={weekBars} />
            </div>
          )}
        >
          Log sessions, track consistency, and review the week without leaving the activity ledger.
        </Masthead>
      )}

      {embedded ? (
        <div className="flex justify-end">
          <Button onClick={openNewDialog}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Log activity
          </Button>
        </div>
      ) : null}

      <StatStrip items={summaryItems} />

      {workouts.length ? (
        <TableShell className="space-y-2 p-3">
                {weeklyGroups.map(([weekKey, group]) => (
                  <Fragment key={weekKey}>
                    <DateGroupHeader className="flex items-center justify-between rounded-md border-0">
                          <span>{group.label}</span>
                          <span className="text-xs text-muted-foreground">
                            {group.totalDuration > 0 ? `${formatNumber(group.totalDuration)}m` : ''}
                            {group.totalCalories > 0 ? ` · ${formatNumber(group.totalCalories)} cal` : ''}
                          </span>
                    </DateGroupHeader>
                    {group.items.map((workout) => {
                      const workoutName = `${workout.type || 'Workout'} ${formatShortDate(workout.date)}`
                      const durationLabel = workout.duration_minutes ? `${formatNumber(workout.duration_minutes)}m` : 'Duration not set'

                      return (
                        <ListRow
                          key={workout.id}
                          className={highlightedWorkoutId === workout.id ? 'ring-2 ring-primary/20' : ''}
                          title={workout.note || workout.type || 'Workout'}
                          subtitle={`${formatShortDate(workout.date)} · ${durationLabel}`}
                          meta={[
                            workout.calories_burned ? `${formatNumber(workout.calories_burned)} calories` : null,
                            workout.steps ? `${formatNumber(workout.steps)} steps` : null,
                          ].filter(Boolean).join(' · ')}
                          leading={<Badge tone={getActivityTone(workout.type)}>{workout.type || 'General'}</Badge>}
                          trailing={(
                            <div className="flex justify-end gap-1">
                              <Button variant="secondary" size="icon" className="h-8 w-8 bg-background" onClick={() => handleEdit(workout)} aria-label={`Edit workout ${workoutName}`}>
                                <Edit className="h-3.5 w-3.5" aria-hidden="true" />
                              </Button>
                              <Button variant="secondary" size="icon" className="h-8 w-8 bg-background text-destructive" onClick={() => { setWorkoutToDelete(workout); setIsDeleteDialogOpen(true) }} aria-label={`Delete workout ${workoutName}`}>
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              </Button>
                            </div>
                          )}
                        />
                      )
                    })}
                  </Fragment>
                ))}
        </TableShell>
      ) : (
        <Surface className="space-y-5 p-5">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div>
              <h2 className="text-sm font-semibold text-foreground">No activities yet</h2>
              <p className="mt-1 text-sm text-muted-foreground">Log an activity to start the weekly view.</p>
            </div>
            <Button onClick={openNewDialog}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Log activity
            </Button>
          </div>
          <WeeklyBars bars={weekBars} />
        </Surface>
      )}

      {/* Create/Edit dialog */}
      <Dialog open={isDialogOpen} onOpenChange={handleDialogClose}>
        <DialogContent className="sm:max-w-[560px]">
          <DialogHeader>
            <DialogTitle>{currentWorkout ? 'Edit activity' : 'Log activity'}</DialogTitle>
            <DialogDescription>Capture the key numbers and a note for context.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="date">Date</Label>
                <Input
                  id="date"
                  name="date"
                  type="date"
                  value={formData.date}
                  onChange={(e) => setFormData({ ...formData, date: e.target.value })}
                  className={formErrors.date ? 'border-destructive' : ''}
                  aria-invalid={formErrors.date ? 'true' : undefined}
                  aria-describedby={formErrors.date ? 'fitness-date-error' : undefined}
                  aria-errormessage={formErrors.date ? 'fitness-date-error' : undefined}
                />
                {formErrors.date ? <p id="fitness-date-error" className="text-sm text-destructive" role="alert">{formErrors.date}</p> : null}
              </div>
              <div className="space-y-2">
              <Label htmlFor="type">Activity type</Label>
                <Select id="type" name="type" value={formData.type} onChange={(e) => setFormData({ ...formData, type: e.target.value })}>
                  <option value="Gym">Gym</option>
                  <option value="Running">Running</option>
                  <option value="Cycling">Cycling</option>
                  <option value="Walking">Walking</option>
                  <option value="Yoga">Yoga</option>
                  <option value="Sports">Sports</option>
                  <option value="Other">Other</option>
                </Select>
              </div>
            </div>
            <div className="grid gap-4 md:grid-cols-3">
              <div className="space-y-2">
                <Label htmlFor="duration" className="flex items-center gap-1"><Timer className="h-3 w-3" aria-hidden="true" /> Minutes</Label>
                <Input
                  id="duration"
                  name="duration_minutes"
                  type="number"
                  placeholder="0"
                  value={formData.duration_minutes}
                  onChange={(e) => setFormData({ ...formData, duration_minutes: e.target.value })}
                  className={formErrors.duration ? 'border-destructive' : ''}
                  aria-invalid={formErrors.duration ? 'true' : undefined}
                  aria-describedby={formErrors.duration ? 'fitness-duration-error' : undefined}
                  aria-errormessage={formErrors.duration ? 'fitness-duration-error' : undefined}
                />
                {formErrors.duration ? <p id="fitness-duration-error" className="text-sm text-destructive" role="alert">{formErrors.duration}</p> : null}
              </div>
              <div className="space-y-2">
                <Label htmlFor="calories" className="flex items-center gap-1"><Flame className="h-3 w-3" aria-hidden="true" /> Calories</Label>
                <Input
                  id="calories"
                  name="calories_burned"
                  type="number"
                  placeholder="0"
                  value={formData.calories_burned}
                  onChange={(e) => setFormData({ ...formData, calories_burned: e.target.value })}
                  className={formErrors.calories ? 'border-destructive' : ''}
                  aria-invalid={formErrors.calories ? 'true' : undefined}
                  aria-describedby={formErrors.calories ? 'fitness-calories-error' : undefined}
                  aria-errormessage={formErrors.calories ? 'fitness-calories-error' : undefined}
                />
                {formErrors.calories ? <p id="fitness-calories-error" className="text-sm text-destructive" role="alert">{formErrors.calories}</p> : null}
              </div>
              <div className="space-y-2">
                <Label htmlFor="steps" className="flex items-center gap-1"><Activity className="h-3 w-3" aria-hidden="true" /> Steps</Label>
                <Input
                  id="steps"
                  name="steps"
                  type="number"
                  placeholder="0"
                  value={formData.steps}
                  onChange={(e) => setFormData({ ...formData, steps: e.target.value })}
                  className={formErrors.steps ? 'border-destructive' : ''}
                  aria-invalid={formErrors.steps ? 'true' : undefined}
                  aria-describedby={formErrors.steps ? 'fitness-steps-error' : undefined}
                  aria-errormessage={formErrors.steps ? 'fitness-steps-error' : undefined}
                />
                {formErrors.steps ? <p id="fitness-steps-error" className="text-sm text-destructive" role="alert">{formErrors.steps}</p> : null}
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="note">Notes</Label>
              <Textarea id="note" name="note" value={formData.note} onChange={(e) => setFormData({ ...formData, note: e.target.value })} placeholder="How did the session go…" rows={3} />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => handleDialogClose(false)}>Cancel</Button>
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
                {currentWorkout ? 'Update' : 'Log activity'}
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
            <Button variant="destructive" onClick={() => { setShowUnsavedWarning(false); setIsDialogOpen(false); setFormData(initialFormState); setCurrentWorkout(null); setFormErrors({}); setHasUnsavedChanges(false) }}>Discard</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <DeleteConfirmDialog
        isOpen={isDeleteDialogOpen}
        onClose={setIsDeleteDialogOpen}
        onConfirm={handleDelete}
        isDeleting={isDeleting}
        title="Delete activity"
        description="This entry will be removed permanently."
      />
    </div>
  )
}
