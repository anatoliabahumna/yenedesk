import { cn } from '@/lib/utils'

function moduleAccent(module) {
  return `hsl(var(--m-${module || 'today'}))`
}

export function Masthead({ module = 'today', kicker, title, children, artifact, className }) {
  return (
    <header
      className={cn(
        'relative overflow-hidden border-b border-border/70 bg-transparent px-1 pb-5 pt-1 md:px-0',
        className,
      )}
      style={{ '--module-accent': moduleAccent(module) }}
    >
      <div className="mb-5 h-px w-20 bg-[var(--module-accent)]" aria-hidden="true" />
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div className="min-w-0">
          {kicker ? (
            <p className="font-data text-xs uppercase text-muted-foreground">{kicker}</p>
          ) : null}
          <h1 className="mt-2 font-display text-3xl font-semibold leading-tight text-foreground md:text-4xl">
            {title}
          </h1>
          {children ? <div className="mt-3 max-w-3xl text-sm leading-6 text-muted-foreground">{children}</div> : null}
        </div>
        {artifact ? <div className="shrink-0 border-l border-border/70 pl-4">{artifact}</div> : null}
      </div>
    </header>
  )
}
