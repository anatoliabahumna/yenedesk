import { Fragment, useMemo } from 'react'
import { Calendar, Coffee, Cookie, Edit, Moon, Plus, Sun, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/app/EmptyState'
import { formatRelativeDate, formatShortDate } from '@/lib/formatters'
import { getLocalDateString } from '@/lib/dates'

const MEAL_TYPE_CONFIG = {
  breakfast: { icon: Coffee, color: 'border-amber-500/20 bg-amber-500/10 text-amber-700 dark:text-amber-300' },
  lunch: { icon: Sun, color: 'border-sky-500/20 bg-sky-500/10 text-sky-700 dark:text-sky-300' },
  dinner: { icon: Moon, color: 'border-indigo-500/20 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300' },
  snack: { icon: Cookie, color: 'border-emerald-500/20 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300' },
}

export function MealPlanList({ mealPlans, recipes, highlightedId, onNew, onEdit, onDelete }) {
  const linkedRecipeTitle = (plan) => recipes.find((r) => r.id === plan.recipe_id)?.title

  const today = getLocalDateString()

  // Group by date, split into today/upcoming/past
  const { todayPlans, upcomingGroups, pastGroups } = useMemo(() => {
    const byDate = {}
    mealPlans.forEach((plan) => {
      const key = plan.date || 'unknown'
      if (!byDate[key]) byDate[key] = []
      byDate[key].push(plan)
    })

    const todayItems = byDate[today] || []
    const upcoming = []
    const past = []

    Object.entries(byDate)
      .sort(([a], [b]) => b.localeCompare(a))
      .forEach(([date, items]) => {
        if (date === today) return
        if (date > today) upcoming.push({ date, items })
        else past.push({ date, items })
      })

    upcoming.sort((a, b) => a.date.localeCompare(b.date))

    return { todayPlans: todayItems, upcomingGroups: upcoming, pastGroups: past }
  }, [mealPlans, today])

  if (!mealPlans.length) {
    return (
      <EmptyState
        icon={Calendar}
        title="No meal plans yet"
        description="Plan upcoming breakfasts, lunches, and dinners."
        action={<Button onClick={onNew}><Plus className="h-4 w-4" aria-hidden="true" />Create Plan</Button>}
      />
    )
  }

  const renderRow = (plan) => {
    const config = MEAL_TYPE_CONFIG[plan.type] || MEAL_TYPE_CONFIG.dinner
    const TypeIcon = config.icon

    return (
      <tr
        key={plan.id}
        className={`group border-b border-border/50 transition-colors last:border-0 ${highlightedId === plan.id ? 'bg-primary/10 ring-2 ring-primary/20' : 'hover:bg-muted/20'}`}
      >
        <td className="px-4 py-3 text-muted-foreground">{formatShortDate(plan.date)}</td>
        <td className="px-4 py-3">
          <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold capitalize ${config.color}`}>
            <TypeIcon className="h-3 w-3" aria-hidden="true" />
            {plan.type}
          </span>
        </td>
        <td className="px-4 py-3 font-medium text-foreground">{linkedRecipeTitle(plan) || '—'}</td>
        <td className="max-w-[220px] truncate px-4 py-3 text-muted-foreground" title={plan.note}>{plan.note || '—'}</td>
        <td className="px-4 py-3">
          <div className="flex justify-end gap-1 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100 sm:opacity-100">
            <Button variant="secondary" size="icon" className="h-8 w-8 bg-background shadow-sm hover:bg-accent hover:text-accent-foreground" onClick={() => onEdit(plan)} aria-label={`Edit meal plan`}>
              <Edit className="h-3.5 w-3.5" />
            </Button>
            <Button variant="secondary" size="icon" className="h-8 w-8 bg-background text-destructive shadow-sm hover:bg-destructive hover:text-destructive-foreground" onClick={() => onDelete(plan)} aria-label={`Delete meal plan`}>
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </div>
        </td>
      </tr>
    )
  }

  const renderDateGroup = (date, items, label) => (
    <Fragment key={date}>
      <tr className="border-b border-border/50 bg-muted/30">
        <td colSpan={5} className="px-4 py-2">
          <span className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
            {label || formatRelativeDate(date)}
            <span className="ml-1.5 font-normal normal-case tracking-normal">{formatShortDate(date)}</span>
          </span>
        </td>
      </tr>
      {items.map(renderRow)}
    </Fragment>
  )

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Button onClick={onNew}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          New Plan
        </Button>
      </div>

      <div className="surface-panel overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] text-sm">
            <thead className="border-b-2 border-border/80">
              <tr className="text-left">
                <th className="h-11 px-4 font-medium text-muted-foreground">Date</th>
                <th className="h-11 px-4 font-medium text-muted-foreground">Type</th>
                <th className="h-11 px-4 font-medium text-muted-foreground">Recipe</th>
                <th className="h-11 px-4 font-medium text-muted-foreground">Note</th>
                <th className="h-11 px-4 text-right font-medium text-muted-foreground">Actions</th>
              </tr>
            </thead>
            <tbody>
              {todayPlans.length > 0 ? renderDateGroup(today, todayPlans, 'Today') : null}
              {upcomingGroups.map(({ date, items }) => renderDateGroup(date, items))}
              {pastGroups.map(({ date, items }) => renderDateGroup(date, items))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
