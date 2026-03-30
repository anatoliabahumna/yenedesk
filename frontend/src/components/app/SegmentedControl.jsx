import { cn } from '@/lib/utils'

export function SegmentedControl({ items, value, onChange, className }) {
  return (
    <div
      className={cn(
        'inline-flex items-center gap-1 rounded-md border border-border bg-muted p-1 max-w-full overflow-x-auto no-scrollbar',
        className,
      )}
      role="tablist"
      aria-orientation="horizontal"
    >
      {items.map((item) => {
        const isActive = item.id === value
        const Icon = item.icon

        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={isActive}
            className={cn(
              'inline-flex min-w-0 items-center justify-center gap-2 rounded-sm px-3 py-2 text-sm font-medium transition-[background-color,color,box-shadow] whitespace-nowrap sm:min-w-[7rem] sm:px-4',
              isActive
                ? 'bg-background text-foreground shadow-sm'
                : 'text-muted-foreground hover:bg-background/50 hover:text-foreground',
            )}
            onClick={() => onChange(item.id)}
          >
            {Icon ? <Icon className="h-4 w-4" aria-hidden="true" /> : null}
            <span>{item.label}</span>
          </button>
        )
      })}
    </div>
  )
}
