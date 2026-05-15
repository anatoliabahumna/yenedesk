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
          <DialogTitle>{currentRecipe ? 'Edit Recipe' : 'New Recipe'}</DialogTitle>
          <DialogDescription>Keep the recipe clear enough to follow without extra cleanup later.</DialogDescription>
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
              autoFocus
            />
            {formErrors.title ? <p className="text-sm text-destructive">{formErrors.title}</p> : null}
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
              {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              {currentRecipe ? 'Update Recipe' : 'Create Recipe'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
