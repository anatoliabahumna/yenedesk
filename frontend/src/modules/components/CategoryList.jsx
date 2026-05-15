import { useMemo } from 'react'
import { ArrowDownCircle, ArrowUpCircle, Edit, Plus, Trash2, Tag } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/app/EmptyState'
import { formatCurrency } from '@/lib/formatters'

export function CategoryList({ categories, transactions, onEdit, onDelete, onNew }) {
  const categoryStats = useMemo(() => {
    const stats = {}
    categories.forEach((c) => { stats[c.id] = { count: 0, total: 0 } })
    ;(transactions || []).forEach((t) => {
      if (stats[t.category_id]) {
        stats[t.category_id].count += 1
        stats[t.category_id].total += Number(t.amount || 0)
      }
    })
    return stats
  }, [categories, transactions])

  if (!categories.length) {
    return (
      <EmptyState
        icon={Tag}
        title="No categories yet"
        description="Create income and expense categories to organize transactions."
        action={<Button onClick={onNew}><Plus className="h-4 w-4" aria-hidden="true" />New Category</Button>}
      />
    )
  }

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Button onClick={onNew}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          New Category
        </Button>
      </div>

      <div className="surface-panel divide-y divide-border/50 overflow-hidden">
        {categories.map((category) => {
          const stats = categoryStats[category.id] || { count: 0, total: 0 }
          return (
            <div key={category.id} className="group flex items-center gap-4 px-5 py-3 transition-colors hover:bg-muted/20">
              <div className="shrink-0">
                {category.kind === 'income' ? (
                  <ArrowUpCircle className="h-4 w-4 text-emerald-500" aria-hidden="true" />
                ) : (
                  <ArrowDownCircle className="h-4 w-4 text-rose-500" aria-hidden="true" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-foreground">{category.name}</p>
                <p className="text-xs text-muted-foreground">
                  {stats.count} transaction{stats.count !== 1 ? 's' : ''}
                  {stats.total > 0 ? ` · ${formatCurrency(stats.total)}` : ''}
                </p>
              </div>
              <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                category.kind === 'income'
                  ? 'border-emerald-500/20 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                  : 'border-rose-500/20 bg-rose-500/10 text-rose-700 dark:text-rose-300'
              }`}>
                {category.kind}
              </span>
              <div className="flex items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100 sm:opacity-100">
                <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => onEdit(category)} aria-label={`Edit ${category.name}`}>
                  <Edit className="h-3.5 w-3.5" />
                </Button>
                <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => onDelete(category)} aria-label={`Delete ${category.name}`}>
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
