import { cn } from '@/lib/utils'

function clampPercent(value, cap) {
  const numericCap = Number(cap) || 0
  if (numericCap <= 0) return 0
  return Math.max(0, Math.min(100, (Number(value) / numericCap) * 100))
}

export function Meter({ value = 0, cap = 100, label, pacePercent, className }) {
  const percent = clampPercent(value, cap)
  const cappedPace = typeof pacePercent === 'number' ? Math.max(0, Math.min(100, pacePercent)) : null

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
        <div className="h-full rounded-full bg-sun" style={{ width: `${percent}%` }} />
        {cappedPace !== null ? (
          <span
            aria-hidden="true"
            className="absolute top-1/2 h-4 w-px -translate-y-1/2 bg-sky"
            style={{ left: `${cappedPace}%` }}
          />
        ) : null}
      </div>
    </div>
  )
}

