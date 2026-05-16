import { cn } from '@/lib/utils'

export function MetricTile({
  label,
  value,
  insight,
  accent = 'sky',
  sparkline,
  meter,
  className,
}) {
  return (
    <section
      className={cn(
        'rounded-lg border border-border/70 bg-card p-4 [box-shadow:var(--shadow-card)]',
        accent === 'sun' ? 'sun-left' : 'accent-left',
        className,
      )}
      aria-label={label}
    >
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-xs font-medium uppercase tracking-[0.12em] text-muted-foreground">{label}</p>
          <p className="mt-1 truncate font-data text-2xl font-semibold text-foreground">{value}</p>
        </div>
        {sparkline ? <div className="shrink-0 pt-1">{sparkline}</div> : null}
      </div>
      {meter ? <div className="mt-4">{meter}</div> : null}
      {insight ? <p className="mt-3 text-xs leading-5 text-muted-foreground">{insight}</p> : null}
    </section>
  )
}

