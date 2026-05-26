import { Fragment, useMemo, useState } from 'react'
import { Edit, Plus, Search, Trash2, Wallet, Sparkles } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ListRow } from '@/components/ui/list-row'
import { DateGroupHeader, TableShell } from '@/components/ui/table'
import { EmptyState } from '@/components/app/EmptyState'
import { formatCurrency, formatMonthYear, formatShortDate } from '@/lib/formatters'
import { useOptionalDeskChatContext } from '@/contexts/deskChatContextValue'

export function TransactionList({ transactions, onEdit, onDelete, onNew }) {
  const [search, setSearch] = useState('')
  const openWithSeed = useOptionalDeskChatContext()?.openWithSeed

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
          <Input name="transaction_search" placeholder="Search transactions…" aria-label="Search transactions" className="pl-10" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <Button onClick={onNew}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          New transaction
        </Button>
      </div>

      {grouped.length ? (
        <TableShell className="space-y-2 p-3">
          {grouped.map(([key, group]) => (
            <Fragment key={key}>
              <DateGroupHeader className="flex items-center justify-between rounded-md border-0">
                <span>{group.label}</span>
                <span className={`font-data text-xs ${group.total >= 0 ? 'text-success' : 'text-danger'}`}>
                  {group.total >= 0 ? '+' : '−'}{formatCurrency(Math.abs(group.total))}
                </span>
              </DateGroupHeader>
              {group.items.map((t) => {
                const transactionName = t.note || `${t.category_name} ${formatShortDate(t.date)}`

                return (
                  <ListRow
                    key={t.id}
                    title={t.category_name}
                    subtitle={t.note || formatShortDate(t.date)}
                    meta={t.note ? formatShortDate(t.date) : ''}
                    leading={<Badge tone={t.category_kind === 'income' ? 'success' : 'danger'}>{t.category_kind}</Badge>}
                    trailing={(
                      <div className="flex items-center gap-2">
                        <span className={`font-data text-sm font-semibold ${t.category_kind === 'income' ? 'text-success' : 'text-danger'}`}>
                          {formatAmount(t.amount, t.category_kind)}
                        </span>
                        {openWithSeed && (
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-primary hover:text-primary hover:bg-primary/5 rounded-full animate-pulse-once"
                            onClick={() => openWithSeed({
                              ref: { module: 'finance', id: t.id, title: t.note || t.category_name, raw: t },
                              prompt: `About transaction "${t.note || t.category_name}": `
                            })}
                            aria-label={`Ask about transaction ${transactionName}`}
                          >
                            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                          </Button>
                        )}
                        <Button variant="secondary" size="icon" className="h-8 w-8 bg-background" onClick={() => onEdit(t)} aria-label={`Edit transaction ${transactionName}`}>
                          <Edit className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>
                        <Button variant="secondary" size="icon" className="h-8 w-8 bg-background text-destructive" onClick={() => onDelete(t)} aria-label={`Delete transaction ${transactionName}`}>
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>
                      </div>
                    )}
                  />
                )
              })}
            </Fragment>
          ))}
        </TableShell>
      ) : (
        <EmptyState
          icon={Wallet}
          title={search ? 'No matching transactions' : 'No transactions yet'}
          description={search ? 'Try a different search term.' : 'Add your first transaction to start tracking.'}
          action={!search ? <Button onClick={onNew}><Plus className="h-4 w-4" aria-hidden="true" />New transaction</Button> : null}
        />
      )}
    </div>
  )
}
