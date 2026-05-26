import { useMemo } from 'react'
import { ArrowDownCircle, ArrowUpCircle, Edit, Plus, Trash2, Tag } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ListRow } from '@/components/ui/list-row'
import { Surface } from '@/components/ui/surface'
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
        action={<Button onClick={onNew}><Plus className="h-4 w-4" aria-hidden="true" />New category</Button>}
      />
    )
  }

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Button onClick={onNew}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          New category
        </Button>
      </div>

      <Surface className="space-y-2 p-3">
        {categories.map((category) => {
          const stats = categoryStats[category.id] || { count: 0, total: 0 }
          return (
            <ListRow
              key={category.id}
              leading={category.kind === 'income' ? (
                  <ArrowUpCircle className="h-4 w-4 text-success" aria-hidden="true" />
                ) : (
                  <ArrowDownCircle className="h-4 w-4 text-danger" aria-hidden="true" />
                )
              }
              title={category.name}
              subtitle={`${stats.count} transaction${stats.count !== 1 ? 's' : ''}${stats.total > 0 ? ` · ${formatCurrency(stats.total)}` : ''}`}
              meta={category.kind}
              trailing={(
                <div className="flex items-center gap-1">
                  <Badge tone={category.kind === 'income' ? 'success' : 'danger'}>{category.kind}</Badge>
                  <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => onEdit(category)} aria-label={`Edit ${category.name}`}>
                    <Edit className="h-3.5 w-3.5" aria-hidden="true" />
                  </Button>
                  <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => onDelete(category)} aria-label={`Delete ${category.name}`}>
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </Button>
                </div>
              )}
            />
          )
        })}
      </Surface>
    </div>
  )
}
