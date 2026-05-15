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
          <DialogTitle>{currentCategory ? 'Edit Category' : 'New Category'}</DialogTitle>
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
              autoFocus
            />
            {formErrors.name ? <p className="text-sm text-destructive">{formErrors.name}</p> : null}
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
              {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              {currentCategory ? 'Update Category' : 'Create Category'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
