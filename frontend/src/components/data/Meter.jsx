import { cn } from '@/lib/utils'

function clampPercent(value, cap) {
  const numericCap = Number(cap) || 0
  if (numericCap <= 0) return 0
  return Math.max(0, Math.min(100, (Number(value) / numericCap) * 100))
}

const fillClasses = {
  neutral: 'bg-foreground/45',
  finance: 'bg-[hsl(var(--m-finance))]',
  fitness: 'bg-[hsl(var(--m-fitness))]',
  meals: 'bg-[hsl(var(--m-meals))]',
  sky: 'bg-sky',
  sun: 'bg-sun',
}

export function Meter({ value = 0, cap = 100, label, pacePercent, accent = 'neutral', className }) {
  const percent = clampPercent(value, cap)
  const cappedPace = typeof pacePercent === 'number' ? Math.max(0, Math.min(100, pacePercent)) : null
  const fillClassName = fillClasses[accent] || fillClasses.neutral

  return (
    <div className={cn('space-y-2', className)}>
      {label ? (
        <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
          <span>{label}</span>
          <span className="font-data">{Math.round(percent)}%</span>
        </div>
      ) : null}
      <div
        className="relative h-2 overflow-hidden rounded-full bg-surface-sunken"
        role="meter"
        aria-valuenow={Math.round(percent)}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div className={cn('h-full rounded-full', fillClassName)} style={{ width: `${percent}%` }} />
        {cappedPace !== null ? (
          <span
            aria-hidden="true"
            className="absolute top-1/2 h-4 w-px -translate-y-1/2 bg-foreground/45"
            style={{ left: `${cappedPace}%` }}
          />
        ) : null}
      </div>
    </div>
  )
}
