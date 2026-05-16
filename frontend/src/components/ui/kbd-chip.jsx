import { cn } from '@/lib/utils'

export function KbdChip({ children, className }) {
  return (
    <kbd
      className={cn(
        'inline-flex h-6 min-w-6 items-center justify-center rounded-md border border-border bg-surface px-1.5 font-mono text-[11px] font-medium leading-none text-muted-foreground shadow-sm',
        className,
      )}
    >
      {children}
    </kbd>
  )
}

