import { cn } from '@/lib/utils'

export function StatStrip({ items, className }) {
  return (
    <div
      className={cn(
        'grid gap-4 rounded-xl border border-border/70 bg-card/80 px-5 py-4',
        items.length <= 2 && 'grid-cols-2',
        items.length === 3 && 'grid-cols-2 md:grid-cols-3',
        items.length >= 4 && 'grid-cols-2 md:grid-cols-4',
        className,
      )}
    >
      {items.map((item, index) => (
        <div
          key={item.label}
          className={cn(
            'space-y-0.5',
            index > 0 && 'md:border-l md:border-border/60 md:pl-4',
          )}
        >
          <p className="text-xs font-medium uppercase tracking-[0.12em] text-muted-foreground">
            {item.label}
          </p>
          <p className="text-lg font-semibold tracking-tight text-foreground">
            {item.value}
          </p>
          {item.sub ? (
            <p className="text-xs text-muted-foreground">{item.sub}</p>
          ) : null}
        </div>
      ))}
    </div>
  )
}
