import { cn } from '@/lib/utils'

export function KbdChip({ children, className }) {
  return (
    <kbd
      className={cn(
        'yd-kbd h-6 min-w-6 rounded-md px-1.5 text-muted-foreground shadow-sm',
        className,
      )}
    >
      {children}
    </kbd>
  )
}
