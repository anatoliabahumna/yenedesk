import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'

export function BuildDialog({ isOpen, onOpenChange, mode, form, setForm, isSubmitting, onSubmit }) {
  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{mode === 'new' ? 'New Build' : 'Edit Build'}</DialogTitle>
          <DialogDescription>Name the build clearly so it is easy to switch between plans later.</DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="build-name">Name</Label>
            <Input
              id="build-name"
              name="build_name"
              value={form.name}
              onChange={(event) => setForm({ ...form, name: event.target.value })}
              autoFocus
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="build-note">Note</Label>
            <Textarea
              id="build-note"
              name="build_note"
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
              Save Build
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
