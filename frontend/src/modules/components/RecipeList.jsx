import { Edit, Plus, Trash2, UtensilsCrossed } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/app/EmptyState'

export function RecipeList({ recipes, mealPlans, highlightedId, onNew, onEdit, onDelete }) {
  const usageCount = (recipeId) => (mealPlans || []).filter((p) => p.recipe_id === recipeId).length

  if (!recipes.length) {
    return (
      <EmptyState
        icon={UtensilsCrossed}
        title="No recipes yet"
        description="Build a concise library of meals you actually repeat."
        action={<Button onClick={onNew}><Plus className="h-4 w-4" aria-hidden="true" />Create Recipe</Button>}
      />
    )
  }

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Button onClick={onNew}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          New Recipe
        </Button>
      </div>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {recipes.map((recipe) => {
          const ingredientCount = (recipe.ingredients || '').split('\n').filter(Boolean).length
          const uses = usageCount(recipe.id)

          return (
            <article key={recipe.id} className={`surface-panel flex flex-col overflow-hidden ${highlightedId === recipe.id ? 'ring-1 ring-primary/30' : ''}`}>
              <div className="flex items-start justify-between gap-2 px-5 pt-4 pb-0">
                <div className="min-w-0">
                  <h2 className="truncate text-base font-semibold text-foreground">{recipe.title}</h2>
                  <div className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
                    <span>{ingredientCount} ingredient{ingredientCount !== 1 ? 's' : ''}</span>
                    {uses > 0 ? (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>Used in {uses} plan{uses !== 1 ? 's' : ''}</span>
                      </>
                    ) : null}
                  </div>
                </div>
                <div className="flex items-center gap-0.5">
                  <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => onEdit(recipe)} aria-label={`Edit ${recipe.title}`}>
                    <Edit className="h-3.5 w-3.5" />
                  </Button>
                  <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => onDelete(recipe)} aria-label={`Delete ${recipe.title}`}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
              <div className="mt-3 space-y-2 px-5 pb-4 text-sm text-muted-foreground">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground/70">Ingredients</p>
                  <p className="mt-0.5 line-clamp-3 whitespace-pre-wrap">{recipe.ingredients || 'None listed.'}</p>
                </div>
                {recipe.steps ? (
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground/70">Steps</p>
                    <p className="mt-0.5 line-clamp-3 whitespace-pre-wrap">{recipe.steps}</p>
                  </div>
                ) : null}
              </div>
            </article>
          )
        })}
      </div>
    </div>
  )
}
