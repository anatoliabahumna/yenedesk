import { Fragment, useMemo, useState } from 'react'
import { Edit, Plus, Search, Trash2, Wallet } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { EmptyState } from '@/components/app/EmptyState'
import { formatCurrency, formatMonthYear, formatShortDate } from '@/lib/formatters'

export function TransactionList({ transactions, onEdit, onDelete, onNew }) {
  const [search, setSearch] = useState('')

  const filteredTransactions = useMemo(() => {
    const query = search.trim().toLowerCase()
    if (!query) return transactions
    return transactions.filter((t) => {
      const note = String(t.note || '').toLowerCase()
      const categoryName = String(t.category_name || '').toLowerCase()
      return note.includes(query) || categoryName.includes(query)
    })
  }, [search, transactions])

  // Group by month
  const grouped = useMemo(() => {
    const groups = {}
    filteredTransactions.forEach((t) => {
      const d = new Date(`${t.date}T12:00:00`)
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
      if (!groups[key]) groups[key] = { label: formatMonthYear(t.date), items: [], total: 0 }
      groups[key].items.push(t)
      groups[key].total += (t.category_kind === 'income' ? 1 : -1) * Number(t.amount || 0)
    })
    return Object.entries(groups).sort(([a], [b]) => b.localeCompare(a))
  }, [filteredTransactions])

  const formatAmount = (amount, kind) => {
    const sign = kind === 'income' ? '+' : '−'
    return `${sign}${formatCurrency(amount)}`
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="relative flex-1 md:max-w-sm">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input name="transaction_search" placeholder="Search transactions…" className="pl-10" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <Button onClick={onNew}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          New Transaction
        </Button>
      </div>

      {grouped.length ? (
        <div className="surface-panel overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="border-b-2 border-border/80">
                <tr className="text-left">
                  <th className="h-11 px-4 font-medium text-muted-foreground">Date</th>
                  <th className="h-11 px-4 font-medium text-muted-foreground">Category</th>
                  <th className="h-11 px-4 font-medium text-muted-foreground">Note</th>
                  <th className="h-11 px-4 text-right font-medium text-muted-foreground">Amount</th>
                  <th className="h-11 px-4 text-right font-medium text-muted-foreground">Actions</th>
                </tr>
              </thead>
              <tbody>
                {grouped.map(([key, group]) => (
                  <Fragment key={key}>
                    <tr className="border-b border-border/50 bg-muted/30">
                      <td colSpan={5} className="px-4 py-2">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">{group.label}</span>
                          <span className={`text-xs font-medium ${group.total >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                            {group.total >= 0 ? '+' : '−'}{formatCurrency(Math.abs(group.total))}
                          </span>
                        </div>
                      </td>
                    </tr>
                    {group.items.map((t) => (
                      <tr key={t.id} className="group border-b border-border/50 transition-colors hover:bg-muted/20 last:border-0">
                        <td className="px-4 py-3 text-muted-foreground">{formatShortDate(t.date)}</td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                            t.category_kind === 'income'
                              ? 'border-emerald-500/20 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                              : 'border-rose-500/20 bg-rose-500/10 text-rose-700 dark:text-rose-300'
                          }`}>
                            {t.category_name}
                          </span>
                        </td>
                        <td className="max-w-[240px] truncate px-4 py-3 text-muted-foreground" title={t.note}>{t.note || '—'}</td>
                        <td className={`px-4 py-3 text-right font-semibold ${
                          t.category_kind === 'income' ? 'text-emerald-700 dark:text-emerald-300' : 'text-rose-700 dark:text-rose-300'
                        }`}>
                          {formatAmount(t.amount, t.category_kind)}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex justify-end gap-1 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100 sm:opacity-100">
                            <Button variant="secondary" size="icon" className="h-8 w-8 bg-background shadow-sm hover:bg-accent hover:text-accent-foreground" onClick={() => onEdit(t)} aria-label={`Edit transaction`}>
                              <Edit className="h-3.5 w-3.5" />
                            </Button>
                            <Button variant="secondary" size="icon" className="h-8 w-8 bg-background text-destructive shadow-sm hover:bg-destructive hover:text-destructive-foreground" onClick={() => onDelete(t)} aria-label={`Delete transaction`}>
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <EmptyState
          icon={Wallet}
          title={search ? 'No matching transactions' : 'No transactions yet'}
          description={search ? 'Try a different search term.' : 'Add your first transaction to start tracking.'}
          action={!search ? <Button onClick={onNew}><Plus className="h-4 w-4" aria-hidden="true" />New Transaction</Button> : null}
        />
      )}
    </div>
  )
}
