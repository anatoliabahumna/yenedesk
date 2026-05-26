import { Fragment, useMemo } from 'react'
import { Coffee, Cookie, Edit, Moon, Plus, Sun, Trash2 } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ListRow } from '@/components/ui/list-row'
import { Surface } from '@/components/ui/surface'
import { DateGroupHeader, TableShell } from '@/components/ui/table'
import { formatRelativeDate, formatShortDate } from '@/lib/formatters'
import { getLocalDateString } from '@/lib/dates'

const MEAL_TYPE_CONFIG = {
  breakfast: { icon: Coffee, tone: 'warning' },
  lunch: { icon: Sun, tone: 'accent' },
  dinner: { icon: Moon, tone: 'neutral' },
  snack: { icon: Cookie, tone: 'success' },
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
      <Surface className="space-y-4 p-5">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div>
            <h2 className="text-sm font-semibold text-foreground">No meal plans yet</h2>
            <p className="mt-1 text-sm text-muted-foreground">Use the seven-day strip above or create a plan here.</p>
          </div>
          <Button onClick={onNew}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Create plan
          </Button>
        </div>
        <div className="grid gap-2 md:grid-cols-7" aria-label="Empty meal plan slots">
          {['Breakfast', 'Lunch', 'Dinner', 'Snack', 'Prep', 'Groceries', 'Open'].map((label) => (
            <div key={label} className="rounded-md border border-dashed border-border bg-surface-muted px-3 py-4 text-center text-xs text-muted-foreground">
              {label}
            </div>
          ))}
        </div>
      </Surface>
    )
  }

  const renderRow = (plan) => {
    const config = MEAL_TYPE_CONFIG[plan.type] || MEAL_TYPE_CONFIG.dinner
    const TypeIcon = config.icon
    const planName = `${plan.type || 'meal'} ${formatShortDate(plan.date)}`

    return (
      <ListRow
        key={plan.id}
        className={highlightedId === plan.id ? 'ring-2 ring-primary/20' : ''}
        title={linkedRecipeTitle(plan) || 'Unlinked meal plan'}
        subtitle={plan.note || formatShortDate(plan.date)}
        meta={plan.note ? formatShortDate(plan.date) : ''}
        leading={(
          <Badge tone={config.tone}>
            <TypeIcon className="mr-1 h-3 w-3" aria-hidden="true" />
            {plan.type}
          </Badge>
        )}
        trailing={(
          <div className="flex justify-end gap-1">
            <Button variant="secondary" size="icon" className="h-8 w-8 bg-background" onClick={() => onEdit(plan)} aria-label={`Edit meal plan ${planName}`}>
              <Edit className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
            <Button variant="secondary" size="icon" className="h-8 w-8 bg-background text-destructive" onClick={() => onDelete(plan)} aria-label={`Delete meal plan ${planName}`}>
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          </div>
        )}
      />
    )
  }

  const renderDateGroup = (date, items, label) => (
    <Fragment key={date}>
      <DateGroupHeader className="rounded-md border-0">
          <span>
            {label || formatRelativeDate(date)}
            <span className="ml-1.5 font-normal normal-case tracking-normal">{formatShortDate(date)}</span>
          </span>
      </DateGroupHeader>
      {items.map(renderRow)}
    </Fragment>
  )

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Button onClick={onNew}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          New plan
        </Button>
      </div>

      <TableShell className="space-y-2 p-3">
              {todayPlans.length > 0 ? renderDateGroup(today, todayPlans, 'Today') : null}
              {upcomingGroups.map(({ date, items }) => renderDateGroup(date, items))}
              {pastGroups.map(({ date, items }) => renderDateGroup(date, items))}
      </TableShell>
    </div>
  )
}
