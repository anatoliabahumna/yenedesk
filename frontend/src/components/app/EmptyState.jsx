import { cn } from '@/lib/utils'

export function EmptyState({ icon: Icon, title, description, action, className }) {
  return (
    <div className={cn('flex flex-col items-center justify-center gap-3 rounded-lg border border-border bg-card p-12 text-center [box-shadow:var(--shadow-card)]', className)}>
      {Icon ? (
        <div className="rounded-full bg-primary/10 p-3.5 text-primary">
          <Icon className="h-7 w-7" aria-hidden="true" />
        </div>
      ) : null}
      <div className="space-y-1.5">
        {title ? <p className="text-base font-semibold text-foreground">{title}</p> : null}
        {description ? <p className="mx-auto max-w-xs text-sm text-muted-foreground">{description}</p> : null}
      </div>
      {action || null}
    </div>
  )
}
