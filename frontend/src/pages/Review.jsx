import { Loader2, RefreshCcw } from 'lucide-react'
import { PageHeader } from '@/components/app/PageHeader'
import { SectionCard } from '@/components/app/SectionCard'
import { StatStrip } from '@/components/app/StatStrip'
import { Button } from '@/components/ui/button'
import { useToast } from '@/components/ui/use-toast'
import { useReviewData } from '@/hooks/useReviewData'
import { apiJsonRequest } from '@/lib/api'
import { formatCurrency, formatDateTime, formatNumber, formatRelativeDate } from '@/lib/formatters'
import { stripRichText } from '@/lib/sanitize'

function NotePreview({ note }) {
  const preview = stripRichText(note.content || '').trim()

  return (
    <div className="rounded-xl border border-border/60 bg-background/70 px-4 py-3">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-semibold text-foreground">{note.title}</p>
        <span className="text-xs uppercase tracking-[0.12em] text-muted-foreground">{note.kind === 'journal' ? 'Journal' : 'Note'}</span>
      </div>
      <p className="mt-1 text-xs text-muted-foreground">{formatDateTime(note.updated_at || note.created_at)}</p>
      <p className="mt-2 line-clamp-3 text-sm text-muted-foreground">{preview || 'No preview available.'}</p>
    </div>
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
      label: 'Spend This Week',
      value: formatCurrency(summary.spendThisWeek),
      sub: 'Current expense total',
    },
    {
      label: 'Workouts',
      value: formatNumber(summary.workoutCount),
      sub: `${formatNumber(summary.workoutMinutes)} minutes`,
    },
    {
      label: 'Meals Planned',
      value: formatNumber(summary.mealsPlanned),
      sub: 'This week',
    },
    {
      label: 'Notes Added',
      value: formatNumber(summary.noteCount),
      sub: 'Notes and journals',
    },
  ]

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
      <div className="flex min-h-[40vh] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Review"
        description="Look back at the week, notice what changed, and decide what carries forward."
        actions={
          <Button variant="outline" onClick={() => refresh()}>
            <RefreshCcw className="h-4 w-4" aria-hidden="true" />
            Refresh
          </Button>
        }
      />

      <StatStrip items={summaryItems} />

      {error ? (
        <div className="rounded-xl border border-destructive/20 bg-destructive/5 px-4 py-3 text-sm text-destructive">
          Some review data could not be loaded. The summary may be incomplete.
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
        <SectionCard
          title="Carry Forward"
          description="Open items that were already hanging around before this week."
        >
          {carryoverTasks.length ? (
            <div className="space-y-3">
              <Button variant="outline" size="sm" onClick={snoozeCarryover}>
                Snooze all to next Monday
              </Button>
              {carryoverTasks.slice(0, 8).map((task) => (
                <div key={task.id} className="rounded-xl border border-border/60 bg-background/70 px-4 py-3">
                  <p className="text-sm font-semibold text-foreground">{task.content}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {task.type === 'focus' ? 'Focus item' : task.type === 'reminder' ? 'Reminder' : 'Task'}
                    {task.due_date ? ` · ${formatRelativeDate(task.due_date)}` : ''}
                  </p>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">No carryover items are waiting on you right now.</p>
          )}
        </SectionCard>

        <SectionCard
          title="Checked Off"
          description="Items currently marked done that still belong in your recent working set."
        >
          {completedTasks.length ? (
            <div className="space-y-3">
              {completedTasks.map((task) => (
                <div key={task.id} className="rounded-xl border border-border/60 bg-background/70 px-4 py-3">
                  <p className="text-sm font-semibold text-foreground">{task.content}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {task.type === 'focus' ? 'Focus item' : task.type === 'reminder' ? 'Reminder' : 'Task'}
                  </p>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">Nothing in the recent set is currently marked complete.</p>
          )}
        </SectionCard>
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.1fr_0.9fr]">
        <SectionCard
          title="Notes And Journal"
          description="What you captured this week that is still worth revisiting."
        >
          {recentNotes.length ? (
            <div className="space-y-3">
              {recentNotes.map((note) => (
                <NotePreview key={note.id} note={note} />
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">No notes or journal entries were updated this week.</p>
          )}
        </SectionCard>

        <div className="space-y-6">
          <SectionCard
            title="Movement"
            description="Recent workouts recorded this week."
          >
            {workouts.length ? (
              <div className="space-y-3">
                {workouts.map((workout) => (
                  <div key={workout.id} className="rounded-xl border border-border/60 bg-background/70 px-4 py-3">
                    <p className="text-sm font-semibold text-foreground">{workout.type || 'Workout'}</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {formatRelativeDate(workout.date)}
                      {workout.duration_minutes ? ` · ${formatNumber(workout.duration_minutes)} min` : ''}
                      {workout.steps ? ` · ${formatNumber(workout.steps)} steps` : ''}
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">No workouts were logged this week.</p>
            )}
          </SectionCard>

          <SectionCard
            title="Money And Meals"
            description="Supporting context for your weekly decisions."
          >
            <div className="space-y-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">Transactions</p>
                {transactions.length ? (
                  <div className="mt-2 space-y-2">
                    {transactions.map((transaction) => (
                      <div key={transaction.id} className="flex items-center justify-between rounded-lg bg-muted/30 px-3 py-2 text-sm">
                        <span className="text-foreground">{transaction.category_name}</span>
                        <span className="text-muted-foreground">{formatCurrency(transaction.amount)}</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="mt-2 text-sm text-muted-foreground">No transactions landed this week.</p>
                )}
              </div>

              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">Meal Plans</p>
                {mealPlans.length ? (
                  <div className="mt-2 space-y-2">
                    {mealPlans.map((meal) => (
                      <div key={meal.id} className="rounded-lg bg-muted/30 px-3 py-2 text-sm">
                        <p className="font-medium text-foreground">{meal.type} · {formatRelativeDate(meal.date)}</p>
                        <p className="mt-1 text-muted-foreground">{meal.note || 'No note attached.'}</p>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="mt-2 text-sm text-muted-foreground">No meal plans were scheduled for this week.</p>
                )}
              </div>
            </div>
          </SectionCard>
        </div>
      </div>
    </div>
  )
}
