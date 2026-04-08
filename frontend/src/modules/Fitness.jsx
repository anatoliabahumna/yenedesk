import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Activity, Dumbbell, Edit, Flame, Loader2, Plus, Timer, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Select } from '@/components/ui/select'
import { useToast } from '@/components/ui/use-toast'
import { PageHeader } from '@/components/app/PageHeader'
import { StatStrip } from '@/components/app/StatStrip'
import { EmptyState } from '@/components/app/EmptyState'
import { formatNumber, formatShortDate, formatRelativeDate, formatWeekLabel } from '@/lib/formatters'
import { apiFetch } from '@/lib/api'
import { getLocalDateString } from '@/lib/dates'

const getActivityBadgeClass = (type) => {
  switch (type?.toLowerCase()) {
    case 'gym': return 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400 border-blue-200 dark:border-blue-800'
    case 'running': return 'bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-400 border-orange-200 dark:border-orange-800'
    case 'cycling': return 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800'
    case 'yoga': return 'bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-400 border-purple-200 dark:border-purple-800'
    case 'walking': return 'bg-teal-100 text-teal-700 dark:bg-teal-900/30 dark:text-teal-400 border-teal-200 dark:border-teal-800'
    case 'sports': return 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400 border-amber-200 dark:border-amber-800'
    default: return 'bg-primary/10 text-primary border-primary/20'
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

export default function Fitness({ embedded = false } = {}) {
  const [workouts, setWorkouts] = useState([])
  const [isLoading, setIsLoading] = useState(true)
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
  const { toast } = useToast()

  const fetchWorkouts = useCallback(async () => {
    try {
      setIsLoading(true)
      const response = await apiFetch('/api/fitness/workouts')
      if (!response.ok) throw new Error('Failed to fetch workouts')
      const data = await response.json()
      setWorkouts(data)
    } catch (error) {
      toast.error('Failed to load workouts', error.message)
    } finally {
      setIsLoading(false)
    }
  }, [toast])

  useEffect(() => { fetchWorkouts() }, [fetchWorkouts])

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
      const url = currentWorkout ? `/api/fitness/workouts/${currentWorkout.id}` : '/api/fitness/workouts'
      const method = currentWorkout ? 'PATCH' : 'POST'
      const payload = {
        ...formData,
        duration_minutes: formData.duration_minutes === '' ? 0 : Number(formData.duration_minutes),
        calories_burned: formData.calories_burned === '' ? 0 : Number(formData.calories_burned),
        steps: formData.steps === '' ? 0 : Number(formData.steps),
      }
      const response = await apiFetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
      if (!response.ok) throw new Error(currentWorkout ? 'Failed to update workout' : 'Failed to create workout')
      const savedWorkout = await response.json()
      setIsDialogOpen(false)
      setFormData(initialFormState)
      setCurrentWorkout(null)
      setHasUnsavedChanges(false)
      setFormErrors({})
      toast.success(currentWorkout ? 'Workout updated' : 'Workout logged')
      await fetchWorkouts()
      if (!currentWorkout && savedWorkout.id) {
        setHighlightedWorkoutId(savedWorkout.id)
        window.setTimeout(() => setHighlightedWorkoutId(null), 3000)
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
      const response = await apiFetch(`/api/fitness/workouts/${workoutToDelete.id}`, { method: 'DELETE' })
      if (!response.ok) throw new Error('Failed to delete workout')
      setIsDeleteDialogOpen(false)
      setWorkoutToDelete(null)
      toast.success('Workout deleted')
      await fetchWorkouts()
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
      <div className="space-y-6">
        <div className="h-20 w-full animate-pulse rounded-xl bg-muted/50" />
        <div className="h-10 w-full animate-pulse rounded-xl bg-muted/30" />
        <div className="surface-panel overflow-hidden">
          {[...Array(5)].map((_, i) => (
            <div key={i} className="flex h-14 items-center gap-4 border-b border-border/50 px-4 last:border-0">
              <div className="h-4 w-24 animate-pulse rounded bg-muted/60" />
              <div className="h-6 w-20 animate-pulse rounded-full bg-muted/60" />
              <div className="h-4 w-16 animate-pulse rounded bg-muted/60" />
            </div>
          ))}
        </div>
      </div>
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
        <PageHeader
          title="Fitness"
          description="Log sessions, track consistency, and review progress."
          actions={
            <Button onClick={openNewDialog}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Log Activity
            </Button>
          }
        />
      )}

      {embedded ? (
        <div className="flex justify-end">
          <Button onClick={openNewDialog}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Log Activity
          </Button>
        </div>
      ) : null}

      <StatStrip items={summaryItems} />

      {workouts.length ? (
        <div className="surface-panel overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm">
              <thead className="border-b-2 border-border/80">
                <tr className="text-left">
                  <th className="h-11 px-4 font-medium text-muted-foreground">Date</th>
                  <th className="h-11 px-4 font-medium text-muted-foreground">Type</th>
                  <th className="h-11 px-4 font-medium text-muted-foreground">Duration</th>
                  <th className="h-11 px-4 font-medium text-muted-foreground">Calories</th>
                  <th className="h-11 px-4 font-medium text-muted-foreground">Steps</th>
                  <th className="h-11 px-4 font-medium text-muted-foreground">Notes</th>
                  <th className="h-11 px-4 text-right font-medium text-muted-foreground">Actions</th>
                </tr>
              </thead>
              <tbody>
                {weeklyGroups.map(([weekKey, group]) => (
                  <Fragment key={weekKey}>
                    <tr className="border-b border-border/50 bg-muted/30">
                      <td colSpan={7} className="px-4 py-2">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">{group.label}</span>
                          <span className="text-xs text-muted-foreground">
                            {group.totalDuration > 0 ? `${formatNumber(group.totalDuration)}m` : ''}
                            {group.totalCalories > 0 ? ` · ${formatNumber(group.totalCalories)} cal` : ''}
                          </span>
                        </div>
                      </td>
                    </tr>
                    {group.items.map((workout) => (
                      <tr
                        key={workout.id}
                        className={`group border-b border-border/50 transition-colors last:border-0 ${highlightedWorkoutId === workout.id ? 'bg-primary/10 ring-2 ring-primary/20' : 'hover:bg-muted/20'}`}
                      >
                        <td className="px-4 py-3 font-medium text-foreground">{formatShortDate(workout.date)}</td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex rounded-md border px-2 py-0.5 text-xs font-semibold ${getActivityBadgeClass(workout.type)}`}>
                            {workout.type || 'General'}
                          </span>
                        </td>
                        <td className="px-4 py-3 font-medium text-foreground">{workout.duration_minutes ? `${formatNumber(workout.duration_minutes)}m` : '—'}</td>
                        <td className="px-4 py-3 text-muted-foreground">{workout.calories_burned ? formatNumber(workout.calories_burned) : '—'}</td>
                        <td className="px-4 py-3 text-muted-foreground">{workout.steps ? formatNumber(workout.steps) : '—'}</td>
                        <td className="max-w-[200px] truncate px-4 py-3 text-muted-foreground" title={workout.note}>{workout.note || '—'}</td>
                        <td className="px-4 py-3">
                          <div className="flex justify-end gap-1 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100 sm:opacity-100">
                            <Button variant="secondary" size="icon" className="h-8 w-8 bg-background shadow-sm hover:bg-accent hover:text-accent-foreground" onClick={() => handleEdit(workout)} aria-label={`Edit ${workout.type}`}>
                              <Edit className="h-3.5 w-3.5" />
                            </Button>
                            <Button variant="secondary" size="icon" className="h-8 w-8 bg-background text-destructive shadow-sm hover:bg-destructive hover:text-destructive-foreground" onClick={() => { setWorkoutToDelete(workout); setIsDeleteDialogOpen(true) }} aria-label={`Delete ${workout.type}`}>
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <EmptyState
          icon={Dumbbell}
          title="No activities yet"
          description="Start tracking workouts to see weekly progress and streaks."
          action={<Button onClick={openNewDialog}><Plus className="h-4 w-4" aria-hidden="true" />Log Activity</Button>}
        />
      )}

      {/* Create/Edit dialog */}
      <Dialog open={isDialogOpen} onOpenChange={handleDialogClose}>
        <DialogContent className="sm:max-w-[560px]">
          <DialogHeader>
            <DialogTitle>{currentWorkout ? 'Edit Activity' : 'Log Activity'}</DialogTitle>
            <DialogDescription>Capture the key numbers and a note for context.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="date">Date</Label>
                <Input id="date" name="date" type="date" value={formData.date} onChange={(e) => setFormData({ ...formData, date: e.target.value })} className={formErrors.date ? 'border-destructive' : ''} />
                {formErrors.date ? <p className="text-sm text-destructive">{formErrors.date}</p> : null}
              </div>
              <div className="space-y-2">
                <Label htmlFor="type">Activity Type</Label>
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
                <Input id="duration" name="duration_minutes" type="number" placeholder="0" value={formData.duration_minutes} onChange={(e) => setFormData({ ...formData, duration_minutes: e.target.value })} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="calories" className="flex items-center gap-1"><Flame className="h-3 w-3" aria-hidden="true" /> Calories</Label>
                <Input id="calories" name="calories_burned" type="number" placeholder="0" value={formData.calories_burned} onChange={(e) => setFormData({ ...formData, calories_burned: e.target.value })} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="steps" className="flex items-center gap-1"><Activity className="h-3 w-3" aria-hidden="true" /> Steps</Label>
                <Input id="steps" name="steps" type="number" placeholder="0" value={formData.steps} onChange={(e) => setFormData({ ...formData, steps: e.target.value })} />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="note">Notes</Label>
              <Textarea id="note" name="note" value={formData.note} onChange={(e) => setFormData({ ...formData, note: e.target.value })} placeholder="How did the session go…" rows={3} />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => handleDialogClose(false)}>Cancel</Button>
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                {currentWorkout ? 'Update' : 'Log Activity'}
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
            <Button variant="destructive" onClick={() => { setShowUnsavedWarning(false); setIsDialogOpen(false); setFormData(initialFormState); setCurrentWorkout(null); setFormErrors({}); setHasUnsavedChanges(false) }}>Discard</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete confirmation */}
      <Dialog open={isDeleteDialogOpen} onOpenChange={setIsDeleteDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete Activity</DialogTitle>
            <DialogDescription>This entry will be removed permanently.</DialogDescription>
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
