import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'

export function RecipeDialog({ isOpen, onOpenChange, currentRecipe, form, setForm, formErrors, isSubmitting, onSubmit }) {
  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{currentRecipe ? 'Edit recipe' : 'New recipe'}</DialogTitle>
          <DialogDescription>Save a recipe for the next meal plan.</DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="recipe-title">Title</Label>
            <Input
              id="recipe-title"
              name="recipe_title"
              value={form.title}
              onChange={(event) => setForm({ ...form, title: event.target.value })}
              className={formErrors.title ? 'border-destructive' : ''}
              aria-invalid={formErrors.title ? 'true' : undefined}
              aria-describedby={formErrors.title ? 'recipe-title-error' : undefined}
              aria-errormessage={formErrors.title ? 'recipe-title-error' : undefined}
              autoFocus
            />
            {formErrors.title ? <p id="recipe-title-error" className="text-sm text-destructive" role="alert">{formErrors.title}</p> : null}
          </div>
          <div className="space-y-2">
            <Label htmlFor="recipe-ingredients">Ingredients</Label>
            <Textarea
              id="recipe-ingredients"
              name="ingredients"
              value={form.ingredients}
              onChange={(event) => setForm({ ...form, ingredients: event.target.value })}
              placeholder="List ingredients one per line…"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="recipe-steps">Steps</Label>
            <Textarea
              id="recipe-steps"
              name="steps"
              value={form.steps}
              onChange={(event) => setForm({ ...form, steps: event.target.value })}
              placeholder="Outline the cooking steps…"
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
              {currentRecipe ? 'Update recipe' : 'Create recipe'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
