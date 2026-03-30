import { Edit, Plus, Trash2, UtensilsCrossed } from 'lucide-react'
import { Button } from '@/components/ui/button'

export function RecipeList({ recipes, highlightedId, onNew, onEdit, onDelete }) {
  if (!recipes.length) {
    return (
      <div className="surface-panel flex flex-col items-center justify-center gap-4 p-16 text-center">
        <div className="rounded-full bg-primary/10 p-4 text-primary">
          <UtensilsCrossed className="h-8 w-8" aria-hidden="true" />
        </div>
        <div className="space-y-2">
          <p className="text-lg font-semibold text-foreground">No recipes yet</p>
          <p className="text-sm text-muted-foreground">Create a concise recipe library for the meals you actually repeat.</p>
        </div>
        <Button onClick={onNew}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          Create Recipe
        </Button>
      </div>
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
        {recipes.map((recipe) => (
          <article key={recipe.id} className={`surface-panel flex flex-col p-5 ${highlightedId === recipe.id ? 'ring-1 ring-primary/30' : ''}`}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="truncate text-lg font-semibold text-foreground">{recipe.title}</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  {(recipe.ingredients || '').split('\n').filter(Boolean).length} ingredients
                </p>
              </div>
              <div className="flex items-center gap-1">
                <Button variant="ghost" size="icon" onClick={() => onEdit(recipe)} aria-label={`Edit recipe ${recipe.title}`}>
                  <Edit className="h-4 w-4" />
                </Button>
                <Button variant="ghost" size="icon" onClick={() => onDelete(recipe)} aria-label={`Delete recipe ${recipe.title}`}>
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            </div>
            <div className="mt-4 space-y-3 text-sm text-muted-foreground">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">Ingredients</p>
                <p className="mt-1 line-clamp-4 whitespace-pre-wrap">{recipe.ingredients || 'No ingredients recorded.'}</p>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">Steps</p>
                <p className="mt-1 line-clamp-5 whitespace-pre-wrap">{recipe.steps || 'No steps recorded yet.'}</p>
              </div>
            </div>
          </article>
        ))}
      </div>
    </div>
  )
}
