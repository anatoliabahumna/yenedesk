import { cn } from '@/lib/utils'

const DAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

const stateClasses = {
  done: 'border-success/45 bg-success/10 text-foreground',
  partial: 'border-sky/45 bg-sky-soft text-foreground',
  missed: 'border-border bg-surface-muted text-muted-foreground',
  empty: 'border-border bg-surface text-muted-foreground',
}

export function WeekRibbon({ days = [], todayIndex = 0, className }) {
  return (
    <div className={cn('grid grid-cols-7 gap-1.5', className)} aria-label="Week status">
      {DAY_LABELS.map((label, index) => {
        const state = days[index]?.state || days[index] || 'empty'
        const isToday = index === todayIndex

        return (
          <div
            key={label}
            className={cn(
              'relative flex min-h-12 flex-col items-center justify-center rounded-md border px-1 text-center text-[11px] font-medium',
              stateClasses[state] || stateClasses.empty,
            )}
            data-today={isToday ? 'true' : undefined}
          >
            <span>{label}</span>
            <span className="mt-0.5 font-data text-[10px] uppercase">{state}</span>
            {isToday ? <span className="absolute -bottom-1 h-1.5 w-1.5 rounded-full bg-sun" aria-label="Today" /> : null}
          </div>
        )
      })}
    </div>
  )
}
