import { cn } from '@/lib/utils'

const accentClasses = {
  sun: 'border-l-sun',
  sky: 'border-l-sky',
  finance: 'border-l-[hsl(var(--m-finance))]',
  fitness: 'border-l-[hsl(var(--m-fitness))]',
  meals: 'border-l-[hsl(var(--m-meals))]',
  neutral: 'border-l-border-strong',
}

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
    <div
      className={cn(
        'rounded-md border border-l-2 border-border/70 bg-transparent p-3',
        accentClasses[accent] || accentClasses.sky,
        className,
      )}
      aria-label={label}
    >
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="font-data text-[11px] uppercase text-muted-foreground">{label}</p>
          <p className="mt-1 truncate font-data text-xl font-semibold text-foreground">{value}</p>
        </div>
        {sparkline ? <div className="shrink-0 pt-1">{sparkline}</div> : null}
      </div>
      {meter ? <div className="mt-3">{meter}</div> : null}
      {insight ? <p className="mt-2 text-xs leading-5 text-muted-foreground">{insight}</p> : null}
    </div>
  )
}
