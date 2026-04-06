import { Fragment, useMemo, useState } from 'react'
import { ClipboardCopy, Download, Edit, ListFilter, Plus, Search, Trash2, Upload } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { formatCurrency } from '@/lib/formatters'

function getSafeExternalUrl(value) {
  try {
    const url = new URL(String(value || ''))
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.toString() : ''
  } catch {
    return ''
  }
}

export function PartList({ parts, onAdd, onEdit, onDelete, onQuickAdd, onExport, onImport, budget, onBudgetChange }) {
  const [search, setSearch] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('')
  const [sort, setSort] = useState('created_desc')
  const [groupByCategory, setGroupByCategory] = useState(true)
  const [showQuickAdd, setShowQuickAdd] = useState(false)
  const [quickPart, setQuickPart] = useState({ category: '', part_name: '', store: '', price: '' })

  const categories = useMemo(
    () => Array.from(new Set(parts.map((part) => part.category).filter(Boolean))).sort((left, right) => left.localeCompare(right)),
    [parts],
  )

  const filteredParts = useMemo(() => {
    let list = parts.slice()
    const query = search.trim().toLowerCase()

    if (query) {
      list = list.filter((part) =>
        [part.part_name, part.category, part.store, part.note].some((value) =>
          String(value || '').toLowerCase().includes(query),
        ),
      )
    }

    if (categoryFilter) {
      list = list.filter((part) => part.category === categoryFilter)
    }

    const [key, direction] = sort.split('_')
    list.sort((left, right) => {
      const sign = direction === 'asc' ? 1 : -1
      if (key === 'price') return sign * ((Number(left.price) || 0) - (Number(right.price) || 0))
      if (key === 'name') return sign * String(left.part_name).localeCompare(String(right.part_name))
      if (key === 'category') return sign * String(left.category).localeCompare(String(right.category))
      return 0
    })

    return list
  }, [parts, search, categoryFilter, sort])

  const groupedParts = useMemo(() => {
    if (!groupByCategory) return { 'All Parts': filteredParts }

    const groups = {}

    filteredParts.forEach((part) => {
      const key = part.category || 'Uncategorized'
      if (!groups[key]) groups[key] = []
      groups[key].push(part)
    })

    return Object.fromEntries(Object.entries(groups).sort(([left], [right]) => left.localeCompare(right)))
  }, [filteredParts, groupByCategory])

  const totalCost = parts.reduce((sum, part) => sum + (Number(part.price) || 0), 0)
  const budgetAmount = Number(budget) || 0
  const budgetProgress = budgetAmount > 0 ? Math.min(100, Math.round((totalCost / budgetAmount) * 100)) : 0

  const handleQuickAddSubmit = (event) => {
    event.preventDefault()
    onQuickAdd(quickPart)
    setQuickPart({ category: '', part_name: '', store: '', price: '' })
  }

  const copyLinks = async () => {
    const links = parts.map((part) => getSafeExternalUrl(part.url)).filter(Boolean).join('\n')
    if (!links) return
    await navigator.clipboard.writeText(links)
  }

  return (
    <div className="space-y-4">
      <div className="surface-panel p-4 space-y-4">
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input
              name="part_search"
              placeholder="Search parts…"
              className="pl-10"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
          <Select value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)} name="part_category_filter">
            <option value="">All categories</option>
            {categories.map((category) => (
              <option key={category} value={category}>
                {category}
              </option>
            ))}
          </Select>
          <Select value={sort} onChange={(event) => setSort(event.target.value)} name="part_sort">
            <option value="created_desc">Recently added</option>
            <option value="price_asc">Price low to high</option>
            <option value="price_desc">Price high to low</option>
            <option value="name_asc">Name A-Z</option>
          </Select>
          <Input
            type="number"
            name="budget"
            placeholder="Budget target"
            value={budget}
            onChange={(event) => onBudgetChange(event.target.value)}
          />
        </div>

        <div className="space-y-2">
          {budgetAmount > 0 ? (
            <>
              <div className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground">Budget</span>
                <span className="font-medium text-foreground">
                  {formatCurrency(totalCost)} / {formatCurrency(budgetAmount)} ({budgetProgress}%)
                </span>
              </div>
              <div className="overflow-hidden rounded-full bg-border/60">
                <div
                  className={`h-2.5 rounded-full transition-[width] ${totalCost > budgetAmount ? 'bg-destructive' : 'bg-primary'}`}
                  style={{ width: `${Math.max(4, budgetProgress)}%` }}
                />
              </div>
            </>
          ) : (
            <p className="text-xs text-muted-foreground">Set a budget target above to track spending.</p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={onAdd}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add Part
          </Button>
          <Button variant={showQuickAdd ? 'secondary' : 'outline'} onClick={() => setShowQuickAdd((currentState) => !currentState)}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Quick Add
          </Button>
          <Button variant={groupByCategory ? 'secondary' : 'outline'} onClick={() => setGroupByCategory((currentState) => !currentState)}>
            <ListFilter className="h-4 w-4" aria-hidden="true" />
            {groupByCategory ? 'Grouped' : 'Flat List'}
          </Button>
          <div className="flex-1" />
          <Button variant="outline" size="icon" onClick={copyLinks} aria-label="Copy part links">
            <ClipboardCopy className="h-4 w-4" />
          </Button>
          <Button variant="outline" size="icon" onClick={onExport} aria-label="Export parts">
            <Download className="h-4 w-4" />
          </Button>
          <label className="inline-flex">
            <span className="sr-only">Import parts</span>
            <input type="file" className="hidden" accept=".json" onChange={onImport} />
            <span className="inline-flex">
              <Button variant="outline" size="icon" type="button" aria-label="Import parts">
                <Upload className="h-4 w-4" />
              </Button>
            </span>
          </label>
        </div>

        {showQuickAdd ? (
          <form onSubmit={handleQuickAddSubmit} className="grid gap-2 rounded-[1rem] border border-border/70 bg-background/80 p-4 md:grid-cols-5">
            <Input
              name="quick_category"
              placeholder="Category"
              value={quickPart.category}
              onChange={(event) => setQuickPart({ ...quickPart, category: event.target.value })}
              required
            />
            <Input
              name="quick_part_name"
              placeholder="Part name"
              value={quickPart.part_name}
              onChange={(event) => setQuickPart({ ...quickPart, part_name: event.target.value })}
              required
            />
            <Input
              name="quick_store"
              placeholder="Store"
              value={quickPart.store}
              onChange={(event) => setQuickPart({ ...quickPart, store: event.target.value })}
            />
            <Input
              type="number"
              name="quick_price"
              placeholder="Price"
              value={quickPart.price}
              onChange={(event) => setQuickPart({ ...quickPart, price: event.target.value })}
            />
            <Button type="submit" variant="secondary">
              Add
            </Button>
          </form>
        ) : null}
      </div>

      <div className="surface-panel overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <thead className="border-b-2 border-border/80 bg-transparent">
              <tr className="text-left">
                <th className="h-12 px-4 font-medium text-muted-foreground">Category</th>
                <th className="h-12 px-4 font-medium text-muted-foreground">Part</th>
                <th className="h-12 px-4 font-medium text-muted-foreground">Store</th>
                <th className="h-12 px-4 text-right font-medium text-muted-foreground">Price</th>
                <th className="h-12 px-4 text-right font-medium text-muted-foreground">Actions</th>
              </tr>
            </thead>
            <tbody>
              {Object.keys(groupedParts).length ? (
                Object.entries(groupedParts).map(([group, groupParts]) => (
                  <Fragment key={group}>
                    {groupByCategory ? (
                      <tr className="border-b border-border/50 bg-muted/35">
                        <td colSpan={5} className="px-4 py-2 text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                          {group}
                          <span className="ml-2 font-normal tracking-normal">
                            {formatCurrency(groupParts.reduce((sum, part) => sum + (Number(part.price) || 0), 0))}
                          </span>
                        </td>
                      </tr>
                    ) : null}
                    {groupParts.map((part) => (
                      <tr key={part.id} className="group border-b border-border/50 transition-colors hover:bg-muted/30 last:border-0">
                        <td className="px-4 py-3 text-muted-foreground">{part.category || '—'}</td>
                        <td className="px-4 py-3">
                          <div className="min-w-0">
                            <p className="truncate font-medium text-foreground">{part.part_name}</p>
                            {getSafeExternalUrl(part.url) ? (
                              <a
                                href={getSafeExternalUrl(part.url)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-xs text-primary underline-offset-4 hover:underline"
                              >
                                Open product link
                              </a>
                            ) : null}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-muted-foreground">{part.store || '—'}</td>
                        <td className="px-4 py-3 text-right font-semibold text-foreground">{formatCurrency(part.price)}</td>
                        <td className="px-4 py-3">
                          <div className="flex justify-end gap-1 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100 sm:opacity-100">
                            <Button variant="secondary" size="icon" className="h-8 w-8 bg-background shadow-sm hover:bg-accent hover:text-accent-foreground" onClick={() => onEdit(part)} aria-label={`Edit ${part.part_name}`}>
                              <Edit className="h-3.5 w-3.5" />
                            </Button>
                            <Button variant="secondary" size="icon" className="h-8 w-8 bg-background text-destructive shadow-sm hover:bg-destructive hover:text-destructive-foreground" onClick={() => onDelete(part)} aria-label={`Delete ${part.part_name}`}>
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </Fragment>
                ))
              ) : (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-muted-foreground">
                    No parts match the current filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
