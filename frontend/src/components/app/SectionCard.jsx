import { cn } from '@/lib/utils'

export function SectionCard({
  title,
  description,
  action,
  children,
  className,
  contentClassName,
  headerClassName,
}) {
  return (
    <section
      className={cn(
        'min-w-0 overflow-hidden rounded-md border border-border/70 bg-transparent',
        className,
      )}
    >
      {(title || description || action) && (
        <div
          className={cn(
            'flex flex-col gap-2.5 border-b border-border/70 px-4 py-4 md:flex-row md:items-start md:justify-between md:px-5',
            headerClassName,
          )}
        >
          <div className="space-y-1">
            {title ? <h2 className="text-base font-semibold leading-6 text-foreground">{title}</h2> : null}
            {description ? <p className="max-w-2xl text-sm leading-5 text-muted-foreground">{description}</p> : null}
          </div>
          {action ? <div className="flex items-center gap-2">{action}</div> : null}
        </div>
      )}
      <div className={cn('min-w-0 px-4 py-4 md:px-5', contentClassName)}>{children}</div>
    </section>
  )
}
