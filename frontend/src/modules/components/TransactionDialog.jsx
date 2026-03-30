import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select } from '@/components/ui/select'

export function TransactionDialog({ isOpen, onOpenChange, currentTransaction, form, setForm, formErrors, isSubmitting, onSubmit, categories }) {
  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{currentTransaction ? 'Edit Transaction' : 'New Transaction'}</DialogTitle>
          <DialogDescription>Transactions update the overview charts and category totals.</DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="transaction-category">Category</Label>
            <Select
              id="transaction-category"
              name="transaction_category"
              value={form.category_id}
              onChange={(event) => setForm({ ...form, category_id: event.target.value })}
              className={formErrors.category_id ? 'border-destructive' : ''}
            >
              <option value="">Select a category</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name} ({category.kind})
                </option>
              ))}
            </Select>
            {formErrors.category_id ? <p className="text-sm text-destructive">{formErrors.category_id}</p> : null}
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="transaction-amount">Amount</Label>
              <Input
                id="transaction-amount"
                name="transaction_amount"
                type="number"
                step="0.01"
                value={form.amount}
                onChange={(event) => setForm({ ...form, amount: event.target.value })}
                className={formErrors.amount ? 'border-destructive' : ''}
              />
              {formErrors.amount ? <p className="text-sm text-destructive">{formErrors.amount}</p> : null}
            </div>
            <div className="space-y-2">
              <Label htmlFor="transaction-date">Date</Label>
              <Input
                id="transaction-date"
                name="transaction_date"
                type="date"
                value={form.date}
                onChange={(event) => setForm({ ...form, date: event.target.value })}
                className={formErrors.date ? 'border-destructive' : ''}
              />
              {formErrors.date ? <p className="text-sm text-destructive">{formErrors.date}</p> : null}
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="transaction-note">Note</Label>
            <Input
              id="transaction-note"
              name="transaction_note"
              value={form.note}
              onChange={(event) => setForm({ ...form, note: event.target.value })}
              placeholder="Optional context…"
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              {currentTransaction ? 'Update Transaction' : 'Create Transaction'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
