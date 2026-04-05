import { useCallback, useEffect, useState } from 'react'
import { Activity, Dumbbell, Edit, Flame, Loader2, Plus, Timer, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Select } from '@/components/ui/select'
import { useToast } from '@/components/ui/use-toast'
import { DiscardChangesDialog } from '@/components/app/DiscardChangesDialog'
import { PageHeader } from '@/components/app/PageHeader'
import { useFormDialogState } from '@/hooks/useFormDialogState'
import { formatNumber, formatShortDate } from '@/lib/formatters'
import { apiJson, apiJsonRequest, apiRequest } from '@/lib/api'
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

function createInitialWorkoutForm() {
  return {
    date: getLocalDateString(),
    type: 'Gym',
    duration_minutes: '',
    calories_burned: '',
    steps: '',
    note: '',
  }
}

function normalizeWorkoutPayload(form) {
  return {
    date: form.date,
    type: form.type,
    duration_minutes: form.duration_minutes === '' ? 0 : Number(form.duration_minutes),
    calories_burned: form.calories_burned === '' ? 0 : Number(form.calories_burned),
    steps: form.steps === '' ? 0 : Number(form.steps),
    note: form.note || '',
  }
}

export default function Fitness() {
  const [workouts, setWorkouts] = useState([])
  const [isLoading, setIsLoading] = useState(true)
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false)
  const [currentWorkout, setCurrentWorkout] = useState(null)
  const [workoutToDelete, setWorkoutToDelete] = useState(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)
  const [formErrors, setFormErrors] = useState({})
  const [highlightedWorkoutId, setHighlightedWorkoutId] = useState(null)
  const { toast } = useToast()
  const workoutDialog = useFormDialogState(createInitialWorkoutForm, {
    onReset: () => {
      setCurrentWorkout(null)
      setFormErrors({})
    },
  })

  const fetchWorkouts = useCallback(async () => {
    try {
      setIsLoading(true)
      const data = await apiJson('/api/fitness/workouts', {}, 'Failed to fetch workouts')
      setWorkouts(data)
    } catch (error) {
      toast.error('Failed to load workouts', error.message)
    } finally {
      setIsLoading(false)
    }
  }, [toast])

  useEffect(() => {
    fetchWorkouts()
  }, [fetchWorkouts])

  const validateForm = () => {
    const payload = normalizeWorkoutPayload(workoutDialog.form)
    const errors = {}

    if (!payload.date) errors.date = 'Date is required'
    if (!Number.isFinite(payload.duration_minutes) || payload.duration_minutes < 0) errors.duration = 'Duration cannot be negative'
    if (!Number.isFinite(payload.calories_burned) || payload.calories_burned < 0) errors.calories = 'Calories cannot be negative'
    if (!Number.isFinite(payload.steps) || payload.steps < 0) errors.steps = 'Steps cannot be negative'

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
      const savedWorkout = await apiJsonRequest(
        url,
        {
          method,
          body: normalizeWorkoutPayload(workoutDialog.form),
        },
        currentWorkout ? 'Failed to update workout' : 'Failed to create workout',
      )

      workoutDialog.closeImmediately()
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
      await apiRequest(`/api/fitness/workouts/${workoutToDelete.id}`, { method: 'DELETE' }, 'Failed to delete workout')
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
    workoutDialog.openNew()
  }

  const handleEdit = (workout) => {
    setCurrentWorkout(workout)
    workoutDialog.openWithForm({
      date: workout.date,
      type: workout.type || 'Gym',
      duration_minutes: workout.duration_minutes || '',
      calories_burned: workout.calories_burned || '',
      steps: workout.steps || '',
      note: workout.note || '',
    })
  }

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="h-24 w-full animate-pulse rounded-xl bg-muted/50" />
        <div className="surface-panel overflow-hidden">
          <div className="h-12 w-full border-b border-border/50 bg-muted/20" />
          {[...Array(5)].map((_, i) => (
            <div key={i} className="flex h-16 items-center gap-4 border-b border-border/50 px-4 last:border-0">
              <div className="h-4 w-24 animate-pulse rounded bg-muted/60" />
              <div className="h-6 w-20 animate-pulse rounded-full bg-muted/60" />
              <div className="h-4 w-16 animate-pulse rounded bg-muted/60" />
              <div className="h-4 w-full max-w-[200px] animate-pulse rounded bg-muted/40" />
            </div>
          ))}
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Fitness"
        description="Log training sessions, steps, calories, and the notes that explain how the day actually felt."
        actions={
          <Button onClick={openNewDialog}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Log Activity
          </Button>
        }
      />

      {workouts.length ? (
        <div className="surface-panel overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <thead className="border-b-2 border-border/80 bg-transparent">
                <tr className="text-left">
                  <th className="h-12 px-4 font-medium text-muted-foreground">Date</th>
                  <th className="h-12 px-4 font-medium text-muted-foreground">Type</th>
                  <th className="h-12 px-4 font-medium text-muted-foreground">Duration</th>
                  <th className="h-12 px-4 font-medium text-muted-foreground">Calories</th>
                  <th className="h-12 px-4 font-medium text-muted-foreground">Steps</th>
                  <th className="h-12 px-4 font-medium text-muted-foreground">Notes</th>
                  <th className="h-12 px-4 text-right font-medium text-muted-foreground">Actions</th>
                </tr>
              </thead>
              <tbody>
                {workouts.map((workout) => (
                  <tr
                    key={workout.id}
                    className={`group border-b border-border/50 transition-colors last:border-0 ${highlightedWorkoutId === workout.id ? 'bg-primary/10 ring-2 ring-primary/20' : 'hover:bg-muted/30'}`}
                  >
                    <td className="px-4 py-4 font-medium text-foreground">{formatShortDate(workout.date)}</td>
                    <td className="px-4 py-4">
                      <span className={`inline-flex rounded-md border px-2.5 py-0.5 text-xs font-semibold ${getActivityBadgeClass(workout.type)}`}>
                        {workout.type || 'General'}
                      </span>
                    </td>
                    <td className="px-4 py-4 font-medium text-foreground">{workout.duration_minutes ? `${formatNumber(workout.duration_minutes)}m` : '—'}</td>
                    <td className="px-4 py-4 text-muted-foreground">{workout.calories_burned ? formatNumber(workout.calories_burned) : '—'}</td>
                    <td className="px-4 py-4 text-muted-foreground">{workout.steps ? formatNumber(workout.steps) : '—'}</td>
                    <td className="max-w-[240px] truncate px-4 py-4 text-muted-foreground" title={workout.note}>{workout.note || '—'}</td>
                    <td className="px-4 py-4">
                      <div className="flex justify-end gap-1 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100 sm:opacity-100">
                        <Button variant="secondary" size="icon" className="h-8 w-8 bg-background shadow-sm hover:bg-accent hover:text-accent-foreground" onClick={() => handleEdit(workout)} aria-label={`Edit ${workout.type || 'activity'}`}>
                          <Edit className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="secondary"
                          size="icon"
                          className="h-8 w-8 bg-background text-destructive shadow-sm hover:bg-destructive hover:text-destructive-foreground"
                          onClick={() => {
                            setWorkoutToDelete(workout)
                            setIsDeleteDialogOpen(true)
                          }}
                          aria-label={`Delete ${workout.type || 'activity'}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="surface-panel flex flex-col items-center justify-center gap-4 p-16 text-center">
          <div className="rounded-full bg-primary/10 p-4 text-primary">
            <Dumbbell className="h-8 w-8" aria-hidden="true" />
          </div>
          <div className="space-y-2">
            <p className="text-lg font-semibold text-foreground">No activities yet</p>
            <p className="text-sm text-muted-foreground">Log the first workout to start building a history.</p>
          </div>
          <Button onClick={openNewDialog}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Log Activity
          </Button>
        </div>
      )}

      <Dialog open={workoutDialog.isOpen} onOpenChange={workoutDialog.handleOpenChange}>
        <DialogContent className="sm:max-w-[560px]">
          <DialogHeader>
            <DialogTitle>{currentWorkout ? 'Edit Activity' : 'Log Activity'}</DialogTitle>
            <DialogDescription>Capture the numbers that matter and a note for context.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="date">Date</Label>
                <Input
                  id="date"
                  name="date"
                  type="date"
                  value={workoutDialog.form.date}
                  onChange={(event) => workoutDialog.setForm({ ...workoutDialog.form, date: event.target.value })}
                  className={formErrors.date ? 'border-destructive ring-destructive' : ''}
                />
                {formErrors.date ? <p className="text-sm text-destructive">{formErrors.date}</p> : null}
              </div>
              <div className="space-y-2">
                <Label htmlFor="type">Activity Type</Label>
                <Select id="type" name="type" value={workoutDialog.form.type} onChange={(event) => workoutDialog.setForm({ ...workoutDialog.form, type: event.target.value })}>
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
                <Label htmlFor="duration" className="flex items-center gap-1">
                  <Timer className="h-3 w-3" aria-hidden="true" /> Minutes
                </Label>
                <Input
                  id="duration"
                  name="duration_minutes"
                  type="number"
                  placeholder="0"
                  value={workoutDialog.form.duration_minutes}
                  onChange={(event) => workoutDialog.setForm({ ...workoutDialog.form, duration_minutes: event.target.value })}
                  className={formErrors.duration ? 'border-destructive ring-destructive' : ''}
                />
                {formErrors.duration ? <p className="text-sm text-destructive">{formErrors.duration}</p> : null}
              </div>
              <div className="space-y-2">
                <Label htmlFor="calories" className="flex items-center gap-1">
                  <Flame className="h-3 w-3" aria-hidden="true" /> Calories
                </Label>
                <Input
                  id="calories"
                  name="calories_burned"
                  type="number"
                  placeholder="0"
                  value={workoutDialog.form.calories_burned}
                  onChange={(event) => workoutDialog.setForm({ ...workoutDialog.form, calories_burned: event.target.value })}
                  className={formErrors.calories ? 'border-destructive ring-destructive' : ''}
                />
                {formErrors.calories ? <p className="text-sm text-destructive">{formErrors.calories}</p> : null}
              </div>
              <div className="space-y-2">
                <Label htmlFor="steps" className="flex items-center gap-1">
                  <Activity className="h-3 w-3" aria-hidden="true" /> Steps
                </Label>
                <Input
                  id="steps"
                  name="steps"
                  type="number"
                  placeholder="0"
                  value={workoutDialog.form.steps}
                  onChange={(event) => workoutDialog.setForm({ ...workoutDialog.form, steps: event.target.value })}
                  className={formErrors.steps ? 'border-destructive ring-destructive' : ''}
                />
                {formErrors.steps ? <p className="text-sm text-destructive">{formErrors.steps}</p> : null}
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="note">Notes</Label>
              <Textarea
                id="note"
                name="note"
                value={workoutDialog.form.note}
                onChange={(event) => workoutDialog.setForm({ ...workoutDialog.form, note: event.target.value })}
                placeholder="How did the session go…"
                rows={3}
              />
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => workoutDialog.handleOpenChange(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                {currentWorkout ? 'Update Activity' : 'Log Activity'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <DiscardChangesDialog
        isOpen={workoutDialog.showDiscardDialog}
        onOpenChange={workoutDialog.setShowDiscardDialog}
        onDiscard={workoutDialog.closeImmediately}
        description="You have unsaved edits in this activity."
      />

      <Dialog open={isDeleteDialogOpen} onOpenChange={setIsDeleteDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete Activity</DialogTitle>
            <DialogDescription>This entry will be removed permanently.</DialogDescription>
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
