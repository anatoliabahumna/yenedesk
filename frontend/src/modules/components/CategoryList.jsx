import { ArrowDownCircle, ArrowUpCircle, Edit, Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'

export function CategoryList({ categories, onEdit, onDelete, onNew }) {
  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Button onClick={onNew}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          New Category
        </Button>
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {categories.map((category) => (
          <div key={category.id} className="surface-panel p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="mb-2 flex items-center gap-2">
                  {category.kind === 'income' ? (
                    <ArrowUpCircle className="h-4 w-4 text-emerald-500" aria-hidden="true" />
                  ) : (
                    <ArrowDownCircle className="h-4 w-4 text-rose-500" aria-hidden="true" />
                  )}
                  <p className="truncate text-sm font-semibold text-foreground">{category.name}</p>
                </div>
                <p className="text-sm text-muted-foreground capitalize">{category.kind} category</p>
              </div>
              <div className="flex items-center gap-1">
                <Button variant="ghost" size="icon" onClick={() => onEdit(category)} aria-label={`Edit ${category.name}`}>
                  <Edit className="h-4 w-4" />
                </Button>
                <Button variant="ghost" size="icon" onClick={() => onDelete(category)} aria-label={`Delete ${category.name}`}>
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            </div>
          </div>
        ))}

        <button
          type="button"
          className="surface-panel flex min-h-[160px] flex-col items-center justify-center gap-3 border-dashed text-muted-foreground transition-[border-color,color,background-color] hover:border-primary/40 hover:text-foreground"
          onClick={onNew}
        >
          <Plus className="h-6 w-6 text-primary" aria-hidden="true" />
          <span className="text-sm font-medium">Add Category</span>
        </button>
      </div>
    </div>
  )
}
