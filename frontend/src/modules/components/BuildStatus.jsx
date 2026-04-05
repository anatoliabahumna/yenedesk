import { useMemo } from 'react'
import { AlertCircle, CheckCircle2, Circle, Clock3, Package, Truck } from 'lucide-react'
import { StatStrip } from '@/components/app/StatStrip'
import { formatCurrency } from '@/lib/formatters'

export function BuildStatus({ parts, orders }) {
  const orderedParts = orders.length
  const deliveredParts = orders.filter((o) => o.status === 'delivered').length
  const inTransit = orders.filter((o) => o.status === 'shipped').length
  const plannedCost = parts.reduce((sum, p) => sum + (Number(p.price) || 0), 0)
  const actualCost = orders.reduce((sum, o) => sum + (Number(o.price) || 0), 0)
  const costDiff = plannedCost - actualCost
  const progressPercent = parts.length ? Math.round((deliveredParts / parts.length) * 100) : 0

  // What's missing: categories with planned parts but no matching orders
  const missingCategories = useMemo(() => {
    const orderedItems = new Set(orders.map((o) => o.item?.toLowerCase()))
    return parts.filter((p) => !orderedItems.has(p.part_name?.toLowerCase()))
  }, [parts, orders])

  const steps = [
    { title: 'Plan Build', status: parts.length > 0 ? 'completed' : 'current', description: `${parts.length} parts planned` },
    {
      title: 'Order Parts',
      status: orderedParts > 0 ? (orderedParts >= parts.length && parts.length > 0 ? 'completed' : 'current') : 'pending',
      description: `${orderedParts} purchases logged`,
    },
    {
      title: 'Receive Parts',
      status: deliveredParts > 0 ? (deliveredParts >= orderedParts && orderedParts > 0 ? 'completed' : 'current') : 'pending',
      description: `${deliveredParts} delivered${inTransit > 0 ? `, ${inTransit} in transit` : ''}`,
    },
    {
      title: 'Assemble',
      status: deliveredParts >= parts.length && parts.length > 0 ? 'current' : 'pending',
      description: 'Ready when all parts arrive',
    },
  ]

  const summaryItems = [
    { label: 'Planned Cost', value: formatCurrency(plannedCost) },
    {
      label: 'Actual Spend',
      value: formatCurrency(actualCost),
      sub: costDiff >= 0 ? `${formatCurrency(costDiff)} under` : `${formatCurrency(Math.abs(costDiff))} over`,
    },
    { label: 'Progress', value: `${progressPercent}%`, sub: `${deliveredParts} of ${parts.length} delivered` },
  ]

  return (
    <div className="space-y-5">
      <StatStrip items={summaryItems} />

      {/* Progress bar */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>Build progress</span>
          <span className="font-medium text-foreground">{progressPercent}%</span>
        </div>
        <div className="overflow-hidden rounded-full bg-border/60">
          <div
            className={`h-2.5 rounded-full transition-[width] ${progressPercent >= 100 ? 'bg-emerald-500' : 'bg-primary'}`}
            style={{ width: `${Math.max(4, progressPercent)}%` }}
          />
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-[1fr_1fr]">
        {/* Checklist */}
        <div className="surface-panel p-5">
          <h3 className="mb-4 text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">Build Checklist</h3>
          <div className="space-y-5">
            {steps.map((step, index) => (
              <div key={step.title} className="flex gap-3">
                <div className="flex flex-col items-center">
                  {step.status === 'completed' ? (
                    <CheckCircle2 className="h-5 w-5 text-emerald-500" aria-hidden="true" />
                  ) : step.status === 'current' ? (
                    <Clock3 className="h-5 w-5 text-primary" aria-hidden="true" />
                  ) : (
                    <Circle className="h-5 w-5 text-muted-foreground/40" aria-hidden="true" />
                  )}
                  {index < steps.length - 1 ? <div className="mt-1.5 h-full w-px bg-border/60" aria-hidden="true" /> : null}
                </div>
                <div className="pb-2">
                  <h4 className="text-sm font-semibold text-foreground">{step.title}</h4>
                  <p className="text-xs text-muted-foreground">{step.description}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* What's missing / in transit */}
        <div className="space-y-4">
          {missingCategories.length > 0 ? (
            <div className="surface-panel p-5">
              <h3 className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                <AlertCircle className="h-3.5 w-3.5 text-amber-500" aria-hidden="true" />
                Not Yet Ordered
              </h3>
              <div className="space-y-2">
                {missingCategories.map((p) => (
                  <div key={p.id} className="flex items-center justify-between rounded-lg bg-muted/30 px-3 py-2 text-sm">
                    <div>
                      <span className="font-medium text-foreground">{p.part_name}</span>
                      <span className="ml-2 text-xs text-muted-foreground">{p.category}</span>
                    </div>
                    {p.price ? <span className="text-muted-foreground">{formatCurrency(p.price)}</span> : null}
                  </div>
                ))}
              </div>
            </div>
          ) : parts.length > 0 ? (
            <div className="surface-panel p-5">
              <h3 className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" />
                All Parts Ordered
              </h3>
              <p className="text-sm text-muted-foreground">Every planned part has a corresponding order.</p>
            </div>
          ) : null}

          {inTransit > 0 ? (
            <div className="surface-panel p-5">
              <h3 className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                <Truck className="h-3.5 w-3.5 text-amber-500" aria-hidden="true" />
                In Transit
              </h3>
              <div className="space-y-2">
                {orders.filter((o) => o.status === 'shipped').map((o) => (
                  <div key={o.id} className="flex items-center justify-between rounded-lg bg-muted/30 px-3 py-2 text-sm">
                    <span className="font-medium text-foreground">{o.item}</span>
                    {o.tracking_number ? <span className="text-xs text-muted-foreground">#{o.tracking_number}</span> : null}
                  </div>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  )
}
