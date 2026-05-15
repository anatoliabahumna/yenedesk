import { cn } from '@/lib/utils'

export function SignalReadout({ label, value, sub, accent = false, className }) {
  return (
    <div
      className={cn(
        'accent-left pl-3 py-1',
        className,
      )}
    >
      <p className="text-[10px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
        {label}
      </p>
      <p
        className={cn(
          'mt-0.5 font-data text-xl font-medium tracking-tight',
          accent ? 'text-primary' : 'text-foreground',
        )}
      >
        {value}
      </p>
      {sub ? (
        <p className="mt-0.5 text-[11px] text-muted-foreground">{sub}</p>
      ) : null}
    </div>
  )
}
