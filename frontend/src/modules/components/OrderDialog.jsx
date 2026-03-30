import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Select } from '@/components/ui/select'

export function OrderDialog({ isOpen, onOpenChange, currentOrder, form, setForm, isSubmitting, onSubmit }) {
  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{currentOrder ? 'Edit Purchase' : 'Log Purchase'}</DialogTitle>
          <DialogDescription>Track order status, vendor details, and the notes you need for delivery.</DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="order-item">Item</Label>
            <Input
              id="order-item"
              name="order_item"
              value={form.item}
              onChange={(event) => setForm({ ...form, item: event.target.value })}
            />
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="order-date">Date</Label>
              <Input
                id="order-date"
                name="order_date"
                type="date"
                value={form.date}
                onChange={(event) => setForm({ ...form, date: event.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="order-status">Status</Label>
              <Select
                id="order-status"
                name="order_status"
                value={form.status}
                onChange={(event) => setForm({ ...form, status: event.target.value })}
              >
                <option value="ordered">Ordered</option>
                <option value="shipped">Shipped</option>
                <option value="delivered">Delivered</option>
                <option value="returned">Returned</option>
                <option value="cancelled">Cancelled</option>
              </Select>
            </div>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="order-store">Store</Label>
              <Input
                id="order-store"
                name="order_store"
                value={form.store}
                onChange={(event) => setForm({ ...form, store: event.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="order-price">Price</Label>
              <Input
                id="order-price"
                name="order_price"
                type="number"
                value={form.price}
                onChange={(event) => setForm({ ...form, price: event.target.value })}
              />
            </div>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="order-courier">Courier</Label>
              <Input
                id="order-courier"
                name="order_courier"
                value={form.courier}
                onChange={(event) => setForm({ ...form, courier: event.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="order-tracking">Tracking Number</Label>
              <Input
                id="order-tracking"
                name="tracking_number"
                value={form.tracking_number}
                onChange={(event) => setForm({ ...form, tracking_number: event.target.value })}
              />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="order-note">Note</Label>
            <Textarea
              id="order-note"
              name="order_note"
              value={form.note}
              onChange={(event) => setForm({ ...form, note: event.target.value })}
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Save Purchase
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
