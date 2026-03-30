import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'

export function PartDialog({ isOpen, onOpenChange, currentPart, form, setForm, isSubmitting, onSubmit }) {
  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{currentPart ? 'Edit Part' : 'Add Part'}</DialogTitle>
          <DialogDescription>Store the part details you need for purchase and comparison later.</DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="part-category">Category</Label>
              <Input
                id="part-category"
                name="part_category"
                value={form.category}
                onChange={(event) => setForm({ ...form, category: event.target.value })}
                placeholder="CPU, GPU, Case…"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="part-name">Part Name</Label>
              <Input
                id="part-name"
                name="part_name"
                value={form.part_name}
                onChange={(event) => setForm({ ...form, part_name: event.target.value })}
                placeholder="Model name"
              />
            </div>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="part-store">Store</Label>
              <Input
                id="part-store"
                name="part_store"
                value={form.store}
                onChange={(event) => setForm({ ...form, store: event.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="part-price">Price</Label>
              <Input
                id="part-price"
                name="part_price"
                type="number"
                value={form.price}
                onChange={(event) => setForm({ ...form, price: event.target.value })}
              />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="part-url">URL</Label>
            <Input
              id="part-url"
              name="part_url"
              value={form.url}
              onChange={(event) => setForm({ ...form, url: event.target.value })}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="part-note">Note</Label>
            <Textarea
              id="part-note"
              name="part_note"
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
              Save Part
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
