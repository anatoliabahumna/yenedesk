import { useMemo, useState } from 'react'
import { CheckCircle, Edit, Package, Plus, RotateCcw, Search, Trash2, Truck, XCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { formatCurrency, formatShortDate } from '@/lib/formatters'

const STATUS_CONFIG = {
  ordered: { color: 'border-sky-500/20 bg-sky-500/10 text-sky-700 dark:text-sky-300', icon: Package },
  shipped: { color: 'border-amber-500/20 bg-amber-500/10 text-amber-700 dark:text-amber-300', icon: Truck },
  delivered: { color: 'border-emerald-500/20 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300', icon: CheckCircle },
  returned: { color: 'border-slate-500/20 bg-slate-500/10 text-slate-700 dark:text-slate-300', icon: RotateCcw },
  cancelled: { color: 'border-rose-500/20 bg-rose-500/10 text-rose-700 dark:text-rose-300', icon: XCircle },
}

export function OrderList({ orders, onAdd, onEdit, onDelete, onStatusChange }) {
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [sort, setSort] = useState('date_desc')

  const filteredOrders = useMemo(() => {
    let list = orders.slice()
    const query = search.trim().toLowerCase()

    if (query) {
      list = list.filter((order) =>
        [order.item, order.store, order.courier, order.tracking_number, order.note].some((value) =>
          String(value || '').toLowerCase().includes(query),
        ),
      )
    }

    if (statusFilter) {
      list = list.filter((order) => order.status === statusFilter)
    }

    const [key, direction] = sort.split('_')
    list.sort((left, right) => {
      const sign = direction === 'asc' ? 1 : -1

      if (key === 'date') return sign * String(left.date).localeCompare(String(right.date))
      if (key === 'price') return sign * ((Number(left.price) || 0) - (Number(right.price) || 0))
      if (key === 'status') return sign * String(left.status).localeCompare(String(right.status))
      return 0
    })

    return list
  }, [orders, search, statusFilter, sort])

  return (
    <div className="space-y-4">
      <div className="surface-panel p-4">
        <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
          <div className="grid flex-1 gap-3 md:grid-cols-3">
            <div className="relative md:col-span-1">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <Input
                name="order_search"
                placeholder="Search orders…"
                className="pl-10"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </div>
            <Select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} name="order_status_filter">
              <option value="">All statuses</option>
              <option value="ordered">Ordered</option>
              <option value="shipped">Shipped</option>
              <option value="delivered">Delivered</option>
              <option value="returned">Returned</option>
              <option value="cancelled">Cancelled</option>
            </Select>
            <Select value={sort} onChange={(event) => setSort(event.target.value)} name="order_sort">
              <option value="date_desc">Newest first</option>
              <option value="date_asc">Oldest first</option>
              <option value="price_desc">Price high to low</option>
              <option value="price_asc">Price low to high</option>
            </Select>
          </div>
          <Button onClick={onAdd}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Log Purchase
          </Button>
        </div>
      </div>

      <div className="surface-panel overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <thead className="border-b-2 border-border/80 bg-transparent">
              <tr className="text-left">
                <th className="h-12 px-4 font-medium text-muted-foreground">Date</th>
                <th className="h-12 px-4 font-medium text-muted-foreground">Item</th>
                <th className="h-12 px-4 font-medium text-muted-foreground">Store</th>
                <th className="h-12 px-4 font-medium text-muted-foreground">Status</th>
                <th className="h-12 px-4 text-right font-medium text-muted-foreground">Price</th>
                <th className="h-12 px-4 text-right font-medium text-muted-foreground">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredOrders.length ? (
                filteredOrders.map((order) => {
                  const config = STATUS_CONFIG[order.status] || STATUS_CONFIG.ordered
                  const StatusIcon = config.icon

                  return (
                    <tr key={order.id} className="group border-b border-border/50 transition-colors hover:bg-muted/30 last:border-0">
                      <td className="px-4 py-3 text-muted-foreground">{formatShortDate(order.date)}</td>
                      <td className="px-4 py-3">
                        <div className="min-w-0">
                          <p className="truncate font-medium text-foreground">{order.item}</p>
                          {order.tracking_number ? (
                            <p className="truncate text-xs text-muted-foreground">Tracking: {order.tracking_number}</p>
                          ) : null}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">{order.store}</td>
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => onStatusChange(order)}
                          className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold capitalize transition-[background-color,border-color,color] ${config.color}`}
                          aria-label={`Change status for ${order.item}`}
                          title="Click to cycle order status"
                        >
                          <StatusIcon className="h-3.5 w-3.5" aria-hidden="true" />
                          {order.status}
                        </button>
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-foreground">{formatCurrency(order.price)}</td>
                      <td className="px-4 py-3">
                        <div className="flex justify-end gap-1 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100 sm:opacity-100">
                          <Button variant="secondary" size="icon" className="h-8 w-8 bg-background shadow-sm hover:bg-accent hover:text-accent-foreground" onClick={() => onEdit(order)} aria-label={`Edit ${order.item}`}>
                            <Edit className="h-3.5 w-3.5" />
                          </Button>
                          <Button variant="secondary" size="icon" className="h-8 w-8 bg-background text-destructive shadow-sm hover:bg-destructive hover:text-destructive-foreground" onClick={() => onDelete(order)} aria-label={`Delete ${order.item}`}>
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  )
                })
              ) : (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-muted-foreground">
                    No orders match the current filters.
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
