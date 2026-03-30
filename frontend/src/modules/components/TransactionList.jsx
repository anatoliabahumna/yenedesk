import { useMemo, useState } from 'react'
import { Edit, Plus, Search, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { formatCurrency, formatShortDate } from '@/lib/formatters'

export function TransactionList({ transactions, onEdit, onDelete, onNew }) {
  const [search, setSearch] = useState('')

  const filteredTransactions = useMemo(() => {
    const query = search.trim().toLowerCase()

    if (!query) return transactions

    return transactions.filter((transaction) => {
      const note = String(transaction.note || '').toLowerCase()
      const categoryName = String(transaction.category_name || '').toLowerCase()
      return note.includes(query) || categoryName.includes(query)
    })
  }, [search, transactions])

  const formatAmount = (amount, kind) => {
    const sign = kind === 'income' ? '+' : '−'
    return `${sign}${formatCurrency(amount)}`
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="relative flex-1 md:max-w-sm">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input
            name="transaction_search"
            placeholder="Search transactions…"
            className="pl-10"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        <Button onClick={onNew}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          New Transaction
        </Button>
      </div>

      <div className="surface-panel overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="border-b-2 border-border/80 bg-transparent">
              <tr className="text-left">
                <th className="h-12 px-4 font-medium text-muted-foreground">Date</th>
                <th className="h-12 px-4 font-medium text-muted-foreground">Category</th>
                <th className="h-12 px-4 font-medium text-muted-foreground">Note</th>
                <th className="h-12 px-4 text-right font-medium text-muted-foreground">Amount</th>
                <th className="h-12 px-4 text-right font-medium text-muted-foreground">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredTransactions.length ? (
                filteredTransactions.map((transaction) => (
                  <tr key={transaction.id} className="group border-b border-border/50 transition-colors hover:bg-muted/30 last:border-0">
                    <td className="px-4 py-3 text-muted-foreground">{formatShortDate(transaction.date)}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex rounded-full border px-3 py-1 text-xs font-semibold ${
                          transaction.category_kind === 'income'
                            ? 'border-emerald-500/20 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                            : 'border-rose-500/20 bg-rose-500/10 text-rose-700 dark:text-rose-300'
                        }`}
                      >
                        {transaction.category_name}
                      </span>
                    </td>
                    <td className="max-w-[260px] truncate px-4 py-3 text-muted-foreground" title={transaction.note}>
                      {transaction.note || '—'}
                    </td>
                    <td
                      className={`px-4 py-3 text-right font-semibold ${
                        transaction.category_kind === 'income'
                          ? 'text-emerald-700 dark:text-emerald-300'
                          : 'text-rose-700 dark:text-rose-300'
                      }`}
                    >
                      {formatAmount(transaction.amount, transaction.category_kind)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-1 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100 sm:opacity-100">
                        <Button
                          variant="secondary"
                          size="icon"
                          className="h-8 w-8 bg-background shadow-sm hover:bg-accent hover:text-accent-foreground"
                          onClick={() => onEdit(transaction)}
                          aria-label={`Edit transaction in ${transaction.category_name}`}
                        >
                          <Edit className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="secondary"
                          size="icon"
                          className="h-8 w-8 bg-background text-destructive shadow-sm hover:bg-destructive hover:text-destructive-foreground"
                          onClick={() => onDelete(transaction)}
                          aria-label={`Delete transaction in ${transaction.category_name}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-muted-foreground">
                    No transactions match the current search.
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
