import { Loader2, RefreshCcw } from 'lucide-react'
import { Masthead } from '@/components/app/Masthead'
import { SectionCard } from '@/components/app/SectionCard'
import { StatStrip } from '@/components/app/StatStrip'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ListRow } from '@/components/ui/list-row'
import { useToast } from '@/components/ui/use-toast'
import { useReviewData } from '@/hooks/useReviewData'
import { apiJsonRequest } from '@/lib/api'
import { formatCurrency, formatDateTime, formatNumber, formatRelativeDate, formatWeekLabel } from '@/lib/formatters'
import { stripRichText } from '@/lib/sanitize'

function isoWeekArtifact() {
  const now = new Date()
  const target = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()))
  const dayNumber = target.getUTCDay() || 7
  target.setUTCDate(target.getUTCDate() + 4 - dayNumber)
  const yearStart = new Date(Date.UTC(target.getUTCFullYear(), 0, 1))
  const week = Math.ceil((((target - yearStart) / 86400000) + 1) / 7)
  return { iso: `${target.getUTCFullYear()}-W${String(week).padStart(2, '0')}`, label: formatWeekLabel(now) }
}

function NotePreview({ note }) {
  const preview = stripRichText(note.content || '').trim()

  return (
    <ListRow
      title={note.title}
      subtitle={preview || undefined}
      meta={formatDateTime(note.updated_at || note.created_at)}
      trailing={<Badge tone="neutral">{note.kind === 'journal' ? 'Journal' : 'Note'}</Badge>}
    />
  )
}

export default function Review() {
  const { toast } = useToast()
  const {
    summary,
    carryoverTasks,
    completedTasks,
    recentNotes,
    workouts,
    mealPlans,
    transactions,
    isLoading,
    error,
    refresh,
  } = useReviewData(toast)

  const summaryItems = [
    {
      label: 'Spent',
      value: formatCurrency(summary.spendThisWeek),
      sub: 'this week',
    },
    {
      label: 'Trained',
      value: formatNumber(summary.workoutCount),
      sub: `${formatNumber(summary.workoutMinutes)} minutes`,
    },
    {
      label: 'Ate',
      value: formatNumber(summary.mealsPlanned),
      sub: 'planned meals',
    },
    {
      label: 'Written',
      value: formatNumber(summary.noteCount),
      sub: 'Notes and journals',
    },
  ]
  const weekArtifact = isoWeekArtifact()

  const snoozeCarryover = async () => {
    const nextMonday = new Date()
    const day = nextMonday.getDay()
    const delta = ((1 - day + 7) % 7) || 7
    nextMonday.setDate(nextMonday.getDate() + delta)
    nextMonday.setHours(9, 0, 0, 0)

    try {
      await Promise.all(carryoverTasks.map((task) =>
        apiJsonRequest(`/api/tasks/${task.id}/snooze`, {
          method: 'PATCH',
          body: { until: nextMonday.toISOString() },
        }, 'Failed to snooze task'),
      ))
      toast.success('Carryover moved to next Monday')
      await refresh()
    } catch (snoozeError) {
      toast.error('Bulk snooze failed', snoozeError.message)
    }
  }

  if (isLoading) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center" role="status" aria-live="polite">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" aria-hidden="true" />
        <span className="sr-only">Loading weekly review…</span>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <Masthead
        module="review"
        kicker="Weekly audit"
        title="Review"
        artifact={(
          <div className="w-full min-w-56 rounded-md border border-border bg-surface-muted/70 p-3 md:w-72">
            <p className="font-data text-2xl font-semibold text-foreground">{weekArtifact.iso}</p>
            <p className="mt-1 text-sm text-muted-foreground">{weekArtifact.label}</p>
          </div>
        )}
      >
        A compact record of what you completed, wrote, spent, trained, and planned to eat this week.
      </Masthead>

      <div className="flex justify-end">
        <Button variant="outline" onClick={() => refresh()}>
          <RefreshCcw className="h-4 w-4" aria-hidden="true" />
          Refresh
        </Button>
      </div>

      <StatStrip items={summaryItems} />

      {error ? (
        <div role="alert" className="rounded-xl border border-destructive/20 bg-destructive/5 px-4 py-3 text-sm text-destructive">
          Some review data could not be loaded. The summary may be incomplete.
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
        <SectionCard
          title="Completed"
          description="Tasks marked done during the current week."
        >
          {completedTasks.length ? (
            <div className="space-y-3">
              {completedTasks.map((task) => (
                <ListRow
                  key={task.id}
                  title={task.content}
                  subtitle={task.type === 'focus' ? 'Focus item' : task.type === 'reminder' ? 'Reminder' : 'Task'}
                />
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">No completed tasks this week.</p>
          )}
        </SectionCard>

        <SectionCard
          title="Carry forward"
          description="Open items created or due before this week."
        >
          {carryoverTasks.length ? (
            <div className="space-y-3">
              <Button variant="outline" size="sm" onClick={snoozeCarryover}>
                Snooze all to next Monday
              </Button>
              {carryoverTasks.slice(0, 8).map((task) => (
                <ListRow
                  key={task.id}
                  title={task.content}
                  subtitle={task.type === 'focus' ? 'Focus item' : task.type === 'reminder' ? 'Reminder' : 'Task'}
                  meta={task.due_date ? formatRelativeDate(task.due_date) : undefined}
                />
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">No carryover. This week starts clean.</p>
          )}
        </SectionCard>
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.1fr_0.9fr]">
        <SectionCard
          title="Written"
          description="What you captured this week that is still worth revisiting."
        >
          {recentNotes.length ? (
            <div className="space-y-3">
              {recentNotes.map((note) => (
                <NotePreview key={note.id} note={note} />
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">Capture notes this week and they will appear here.</p>
          )}
        </SectionCard>

        <div className="space-y-6">
          <SectionCard
            title="Trained"
            description="Recent workouts recorded this week."
          >
            {workouts.length ? (
              <div className="space-y-3">
                {workouts.map((workout) => (
                  <ListRow
                    key={workout.id}
                    title={workout.type || 'Workout'}
                    subtitle={formatRelativeDate(workout.date)}
                    meta={[
                      workout.duration_minutes ? `${formatNumber(workout.duration_minutes)} min` : null,
                      workout.steps ? `${formatNumber(workout.steps)} steps` : null,
                    ].filter(Boolean).join(' · ')}
                  />
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">Log a workout to make this review useful.</p>
            )}
          </SectionCard>

          <SectionCard
            title="Spent and ate"
            description="Money and meal context for your weekly decisions."
          >
            <div className="space-y-4">
              <div>
                <p className="text-sm font-semibold text-foreground">Transactions</p>
                {transactions.length ? (
                  <div className="mt-2 space-y-2">
                    {transactions.map((transaction) => (
                      <ListRow
                        key={transaction.id}
                        title={transaction.category_name}
                        trailing={<span className="text-sm text-muted-foreground">{formatCurrency(transaction.amount)}</span>}
                      />
                    ))}
                  </div>
                ) : (
                  <p className="mt-2 text-sm text-muted-foreground">Add transactions to review this week's spending.</p>
                )}
              </div>

              <div>
                <p className="text-sm font-semibold text-foreground">Meal plans</p>
                {mealPlans.length ? (
                  <div className="mt-2 space-y-2">
                    {mealPlans.map((meal) => (
                      <ListRow
                        key={meal.id}
                        title={`${meal.type} · ${formatRelativeDate(meal.date)}`}
                        subtitle={meal.note || 'Prep notes not added yet.'}
                      />
                    ))}
                  </div>
                ) : (
                  <p className="mt-2 text-sm text-muted-foreground">Plan meals to compare food context with the week.</p>
                )}
              </div>
            </div>
          </SectionCard>
        </div>
      </div>
    </div>
  )
}
