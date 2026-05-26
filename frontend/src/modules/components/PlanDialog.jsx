import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Select } from '@/components/ui/select'

export function PlanDialog({ isOpen, onOpenChange, currentPlan, form, setForm, formErrors, isSubmitting, onSubmit, recipes }) {
  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{currentPlan ? 'Edit meal plan' : 'New meal plan'}</DialogTitle>
          <DialogDescription>Use plans to anchor recipes to the days you intend to cook them.</DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="plan-date">Date</Label>
              <Input
                id="plan-date"
                name="plan_date"
                type="date"
                value={form.date}
                onChange={(event) => setForm({ ...form, date: event.target.value })}
                className={formErrors.date ? 'border-destructive' : ''}
                aria-invalid={formErrors.date ? 'true' : undefined}
                aria-describedby={formErrors.date ? 'plan-date-error' : undefined}
                aria-errormessage={formErrors.date ? 'plan-date-error' : undefined}
              />
              {formErrors.date ? <p id="plan-date-error" className="text-sm text-destructive" role="alert">{formErrors.date}</p> : null}
            </div>
            <div className="space-y-2">
              <Label htmlFor="plan-type">Meal Type</Label>
              <Select
                id="plan-type"
                name="plan_type"
                value={form.type}
                onChange={(event) => setForm({ ...form, type: event.target.value })}
              >
                <option value="breakfast">Breakfast</option>
                <option value="lunch">Lunch</option>
                <option value="dinner">Dinner</option>
                <option value="snack">Snack</option>
              </Select>
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="plan-recipe">Recipe</Label>
            <Select
              id="plan-recipe"
              name="plan_recipe"
              value={form.recipe_id}
              onChange={(event) => setForm({ ...form, recipe_id: event.target.value })}
            >
              <option value="">No linked recipe</option>
              {recipes.map((recipe) => (
                <option key={recipe.id} value={recipe.id}>
                  {recipe.title}
                </option>
              ))}
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="plan-note">Note</Label>
            <Textarea
              id="plan-note"
              name="plan_note"
              value={form.note}
              onChange={(event) => setForm({ ...form, note: event.target.value })}
              placeholder="Optional note for the plan…"
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
              {currentPlan ? 'Update meal plan' : 'Create meal plan'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
