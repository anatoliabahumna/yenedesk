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
        'min-w-0 overflow-hidden rounded-[1.25rem] border border-border/70 bg-card/90 shadow-[0_18px_50px_-32px_rgba(15,23,42,0.55)] backdrop-blur-sm',
        className,
      )}
    >
      {(title || description || action) && (
        <div
          className={cn(
            'flex flex-col gap-3 border-b border-border/70 px-5 py-4 md:flex-row md:items-start md:justify-between md:px-6',
            headerClassName,
          )}
        >
          <div className="space-y-1">
            {title ? <h2 className="text-sm font-semibold uppercase tracking-[0.16em] text-muted-foreground">{title}</h2> : null}
            {description ? <p className="text-sm leading-6 text-muted-foreground">{description}</p> : null}
          </div>
          {action ? <div className="flex items-center gap-2">{action}</div> : null}
        </div>
      )}
      <div className={cn('min-w-0 px-5 py-5 md:px-6', contentClassName)}>{children}</div>
    </section>
  )
}
