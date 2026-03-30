import { Calendar, Edit, Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { formatShortDate } from '@/lib/formatters'

export function MealPlanList({ mealPlans, recipes, highlightedId, onNew, onEdit, onDelete }) {
  const linkedRecipeTitle = (plan) => recipes.find((recipe) => recipe.id === plan.recipe_id)?.title

  if (!mealPlans.length) {
    return (
      <div className="surface-panel flex flex-col items-center justify-center gap-4 p-16 text-center">
        <div className="rounded-full bg-primary/10 p-4 text-primary">
          <Calendar className="h-8 w-8" aria-hidden="true" />
        </div>
        <div className="space-y-2">
          <p className="text-lg font-semibold text-foreground">No meal plans yet</p>
          <p className="text-sm text-muted-foreground">Create the first plan to organize upcoming breakfasts, lunches, or dinners.</p>
        </div>
        <Button onClick={onNew}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          Create Meal Plan
        </Button>
      </div>
    )
  }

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
          <table className="w-full min-w-[720px] text-sm">
            <thead className="border-b-2 border-border/80 bg-transparent">
              <tr className="text-left">
                <th className="h-12 px-4 font-medium text-muted-foreground">Date</th>
                <th className="h-12 px-4 font-medium text-muted-foreground">Type</th>
                <th className="h-12 px-4 font-medium text-muted-foreground">Recipe</th>
                <th className="h-12 px-4 font-medium text-muted-foreground">Note</th>
                <th className="h-12 px-4 text-right font-medium text-muted-foreground">Actions</th>
              </tr>
            </thead>
            <tbody>
              {mealPlans.map((plan) => (
                <tr key={plan.id} className={`group border-b border-border/50 transition-colors last:border-0 ${highlightedId === plan.id ? 'bg-primary/10 ring-2 ring-primary/20' : 'hover:bg-muted/30'}`}>
                  <td className="px-4 py-3 text-muted-foreground">{formatShortDate(plan.date)}</td>
                  <td className="px-4 py-3 capitalize text-muted-foreground">{plan.type}</td>
                  <td className="px-4 py-3 font-medium text-foreground">{linkedRecipeTitle(plan) || '—'}</td>
                  <td className="max-w-[260px] truncate px-4 py-3 text-muted-foreground" title={plan.note}>{plan.note || '—'}</td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-1 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100 sm:opacity-100">
                      <Button variant="secondary" size="icon" className="h-8 w-8 bg-background shadow-sm hover:bg-accent hover:text-accent-foreground" onClick={() => onEdit(plan)} aria-label={`Edit meal plan for ${plan.date}`}>
                        <Edit className="h-3.5 w-3.5" />
                      </Button>
                      <Button variant="secondary" size="icon" className="h-8 w-8 bg-background text-destructive shadow-sm hover:bg-destructive hover:text-destructive-foreground" onClick={() => onDelete(plan)} aria-label={`Delete meal plan for ${plan.date}`}>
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
    </div>
  )
}
