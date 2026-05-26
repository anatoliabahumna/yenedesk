import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select } from '@/components/ui/select'

export function CategoryDialog({ isOpen, onOpenChange, currentCategory, form, setForm, formErrors, isSubmitting, onSubmit }) {
  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{currentCategory ? 'Edit category' : 'New category'}</DialogTitle>
          <DialogDescription>Categories help group income and expense transactions.</DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="category-name">Name</Label>
            <Input
              id="category-name"
              name="category_name"
              value={form.name}
              onChange={(event) => setForm({ ...form, name: event.target.value })}
              className={formErrors.name ? 'border-destructive' : ''}
              aria-invalid={formErrors.name ? 'true' : undefined}
              aria-describedby={formErrors.name ? 'category-name-error' : undefined}
              aria-errormessage={formErrors.name ? 'category-name-error' : undefined}
              autoFocus
            />
            {formErrors.name ? <p id="category-name-error" className="text-sm text-destructive" role="alert">{formErrors.name}</p> : null}
          </div>
          <div className="space-y-2">
            <Label htmlFor="category-kind">Type</Label>
            <Select
              id="category-kind"
              name="category_kind"
              value={form.kind}
              onChange={(event) => setForm({ ...form, kind: event.target.value })}
            >
              <option value="expense">Expense</option>
              <option value="income">Income</option>
            </Select>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
              {currentCategory ? 'Update category' : 'Create category'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
