import { Edit, Plus, Trash2, UtensilsCrossed } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ListRow } from '@/components/ui/list-row'
import { Surface } from '@/components/ui/surface'
import { EmptyState } from '@/components/app/EmptyState'

export function RecipeList({ recipes, mealPlans, highlightedId, onNew, onEdit, onDelete }) {
  const usageCount = (recipeId) => (mealPlans || []).filter((p) => p.recipe_id === recipeId).length

  if (!recipes.length) {
    return (
      <EmptyState
        icon={UtensilsCrossed}
        title="No recipes yet"
        description="Build a concise library of meals you actually repeat."
        action={<Button onClick={onNew}><Plus className="h-4 w-4" aria-hidden="true" />Create recipe</Button>}
      />
    )
  }

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Button onClick={onNew}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          New recipe
        </Button>
      </div>
      <Surface className="space-y-2 p-3">
        {recipes.map((recipe) => {
          const ingredientCount = (recipe.ingredients || '').split('\n').filter(Boolean).length
          const uses = usageCount(recipe.id)

          return (
            <ListRow
              key={recipe.id}
              className={highlightedId === recipe.id ? 'ring-1 ring-primary/30' : ''}
              title={recipe.title}
              subtitle={`${ingredientCount} ingredient${ingredientCount !== 1 ? 's' : ''}${uses > 0 ? ` · Used in ${uses} plan${uses !== 1 ? 's' : ''}` : ''}`}
              meta={recipe.ingredients || 'Ingredients not listed yet.'}
              trailing={(
                <div className="flex items-center gap-1">
                  <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => onEdit(recipe)} aria-label={`Edit ${recipe.title}`}>
                    <Edit className="h-3.5 w-3.5" aria-hidden="true" />
                  </Button>
                  <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => onDelete(recipe)} aria-label={`Delete ${recipe.title}`}>
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </Button>
                </div>
              )}
            >
              {recipe.steps ? <p className="mt-2 line-clamp-2 text-sm text-muted-foreground">{recipe.steps}</p> : null}
            </ListRow>
          )
        })}
      </Surface>
    </div>
  )
}
