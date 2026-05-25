import { Check, Cloud, Sparkles } from 'lucide-react'
import { cn } from '@/lib/utils'

export function YDKbd({ children, className }) {
  return <span className={cn('yd-kbd', className)}>{children}</span>
}

export function YDPill({ children, tone = 'neutral', className }) {
  const toneClass = {
    neutral: '',
    sage: 'yd-pill-sage',
    warm: 'yd-pill-warm',
    amber: 'yd-pill-amber',
    ghost: 'yd-pill-ghost',
  }[tone]

  return <span className={cn('yd-pill', toneClass, className)}>{children}</span>
}

export function YDCheck({ checked = false, onClick, label }) {
  const Component = onClick ? 'button' : 'span'

  return (
    <Component
      type={onClick ? 'button' : undefined}
      className="yd-check"
      data-checked={checked ? 'true' : 'false'}
      onClick={onClick}
      aria-label={label}
      aria-hidden={label ? undefined : 'true'}
    >
      {checked ? <Check className="h-2.5 w-2.5" aria-hidden="true" /> : null}
    </Component>
  )
}

export function YDSectionTitle({ eyebrow, title, action, className }) {
  return (
    <div className={cn('mb-2 flex items-baseline gap-2.5', className)}>
      <div className="flex min-w-0 flex-1 items-baseline gap-2.5">
        {eyebrow ? <span className="yd-eyebrow shrink-0">{eyebrow}</span> : null}
        {title ? <span className="truncate text-[13px] font-semibold tracking-normal text-foreground">{title}</span> : null}
      </div>
      {action ? <div className="shrink-0 text-[11px] text-muted-foreground">{action}</div> : null}
    </div>
  )
}

export function YDTimeChip({ time = 'local', temp = '—', cond = 'weather', className }) {
  return (
    <div className={cn('inline-flex items-center gap-2.5 rounded-[5px] bg-surface-muted px-2.5 py-1 font-data text-[11px] text-foreground', className)}>
      <span>{time}</span>
      <span className="h-2.5 w-px bg-border/80" aria-hidden="true" />
      <Cloud className="h-3 w-3" aria-hidden="true" />
      <span>{temp}</span>
      <span className="text-muted-foreground">{cond}</span>
    </div>
  )
}

export function YDAskBar({ placeholder = 'Ask Desk Chat…', onClick, actionLabel = 'Desk Chat', className }) {
  const interactive = typeof onClick === 'function'

  return (
    <button
      type="button"
      onClick={interactive ? onClick : undefined}
      disabled={!interactive}
      className={cn(
        'flex w-full items-center gap-2.5 rounded-lg border border-border/80 bg-surface-muted px-3 py-2 text-left text-[12.5px] text-muted-foreground transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        interactive ? 'hover:border-border hover:bg-surface' : 'cursor-not-allowed opacity-70',
        className,
      )}
      aria-label={placeholder}
      aria-disabled={interactive ? undefined : 'true'}
    >
      <Sparkles className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
      <span className="min-w-0 flex-1 truncate">{placeholder}</span>
      {actionLabel ? <span className="hidden font-data text-[10px] text-muted-foreground sm:inline">{actionLabel}</span> : null}
      {interactive ? <YDKbd>⌘K</YDKbd> : null}
    </button>
  )
}

export function YDStat({ label, value, sub, tone = 'neutral' }) {
  return (
    <div className="flex flex-col items-end">
      <div className="flex items-baseline gap-1">
        <span className={cn('font-data text-lg font-medium leading-none', tone === 'warm' ? 'text-[hsl(var(--m-inbox))]' : 'text-foreground')}>
          {value}
        </span>
        {sub ? <span className="font-data text-[10px] text-muted-foreground">{sub}</span> : null}
      </div>
      <span className="font-data text-[9.5px] uppercase tracking-[0.12em] text-muted-foreground">{label}</span>
    </div>
  )
}

export function YDGhostRow({ children, action = '↵ add', className }) {
  return (
    <div className={cn('yd-ghost', className)}>
      <span className="min-w-0 flex-1">{children}</span>
      <span className="inline-flex shrink-0 items-center gap-1 text-muted-foreground">
        <YDKbd>{action.split(' ')[0]}</YDKbd>
        <span>{action.split(' ').slice(1).join(' ')}</span>
      </span>
    </div>
  )
}
