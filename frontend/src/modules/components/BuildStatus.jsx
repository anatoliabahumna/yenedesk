import { CheckCircle2, Circle, Clock3 } from 'lucide-react'
import { formatCurrency } from '@/lib/formatters'

export function BuildStatus({ parts, orders }) {
  const orderedParts = orders.length
  const deliveredParts = orders.filter((order) => order.status === 'delivered').length
  const plannedCost = parts.reduce((sum, part) => sum + (Number(part.price) || 0), 0)
  const actualCost = orders.reduce((sum, order) => sum + (Number(order.price) || 0), 0)
  const costDiff = plannedCost - actualCost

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
      description: `${deliveredParts} deliveries marked complete`,
    },
    {
      title: 'Assemble',
      status: deliveredParts >= parts.length && parts.length > 0 ? 'current' : 'pending',
      description: 'Ready when every planned part has arrived',
    },
  ]

  return (
    <div className="space-y-6">
      <div className="grid gap-4 md:grid-cols-3">
        <div className="surface-panel p-5">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">Planned Cost</p>
          <p className="mt-2 text-2xl font-semibold text-foreground">{formatCurrency(plannedCost)}</p>
        </div>
        <div className="surface-panel p-5">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">Actual Spend</p>
          <p className="mt-2 text-2xl font-semibold text-foreground">{formatCurrency(actualCost)}</p>
          <p className="mt-2 text-sm text-muted-foreground">
            {costDiff >= 0 ? `${formatCurrency(costDiff)} under plan` : `${formatCurrency(Math.abs(costDiff))} over plan`}
          </p>
        </div>
        <div className="surface-panel p-5">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">Progress</p>
          <p className="mt-2 text-2xl font-semibold text-foreground">
            {parts.length ? Math.round((deliveredParts / parts.length) * 100) : 0}%
          </p>
          <p className="mt-2 text-sm text-muted-foreground">Parts delivered</p>
        </div>
      </div>

      <div className="surface-panel p-6">
        <div className="mb-6 border-b border-border/70 pb-4">
          <h3 className="text-sm font-semibold uppercase tracking-[0.18em] text-muted-foreground">Build Checklist</h3>
        </div>

        <div className="space-y-6">
          {steps.map((step, index) => (
            <div key={step.title} className="flex gap-4">
              <div className="flex flex-col items-center">
                {step.status === 'completed' ? (
                  <CheckCircle2 className="h-6 w-6 text-emerald-500" aria-hidden="true" />
                ) : step.status === 'current' ? (
                  <Clock3 className="h-6 w-6 text-primary" aria-hidden="true" />
                ) : (
                  <Circle className="h-6 w-6 text-muted-foreground" aria-hidden="true" />
                )}
                {index < steps.length - 1 ? <div className="mt-2 h-full w-px bg-border" aria-hidden="true" /> : null}
              </div>
              <div className="pb-3">
                <h4 className="text-base font-semibold text-foreground">{step.title}</h4>
                <p className="text-sm text-muted-foreground">{step.description}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
