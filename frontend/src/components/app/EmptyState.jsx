import { cn } from '@/lib/utils'
import { Surface } from '@/components/ui/surface'

export function EmptyState({ icon: Icon, title, description, action, className }) {
  return (
    <Surface className={cn('flex flex-col items-center justify-center gap-3 p-8 text-center', className)}>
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
    </Surface>
  )
}
