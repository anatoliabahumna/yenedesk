import { Input } from '@/components/ui/input'
import { FieldLabel } from '@/components/ui/field-label'
import { Badge } from '@/components/ui/badge'
import { Surface } from '@/components/ui/surface'
import { getSourceLabel } from './constants'

export function StatusChip({ tone = 'muted', children }) {
  return <Badge tone={tone === 'muted' ? 'neutral' : tone}>{children}</Badge>
}

export function ConfigField({
  id,
  label,
  value,
  onChange,
  placeholder,
  type = 'text',
  disabled = false,
  hint,
  source,
  statusLabel,
  action,
}) {
  const meta = [statusLabel, source ? getSourceLabel(source) : null].filter(Boolean)
  const metaId = meta.length ? `${id}-meta` : null
  const hintId = hint ? `${id}-hint` : null
  const describedBy = [metaId, hintId].filter(Boolean).join(' ') || undefined

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-3">
        <FieldLabel htmlFor={id}>{label}</FieldLabel>
        {action ? <div className="flex items-center gap-2">{action}</div> : null}
      </div>
      <Input
        id={id}
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        type={type}
        disabled={disabled}
        autoComplete={type === 'password' ? 'new-password' : 'off'}
        aria-describedby={describedBy}
      />
      {meta.length || hint ? (
        <div className="space-y-1 text-xs text-muted-foreground">
          {meta.length ? <p id={metaId}>{meta.join(' · ')}</p> : null}
          {hint ? <p id={hintId}>{hint}</p> : null}
        </div>
      ) : null}
    </div>
  )
}

export function StatusRows({ rows }) {
  return (
    <dl className="divide-y divide-border border-y border-border/70">
      {rows.map((row) => (
        <div key={row.label} className="grid gap-1 py-3 sm:grid-cols-[9rem_1fr] sm:gap-4">
          <dt className="yd-eyebrow">{row.label}</dt>
          <dd className="min-w-0 text-sm font-medium leading-5 text-foreground">
            <span className={row.breakAll ? 'break-all' : ''}>{row.value || 'Not set'}</span>
            {row.meta ? <span className="mt-1 block text-xs text-muted-foreground">{row.meta}</span> : null}
          </dd>
        </div>
      ))}
    </dl>
  )
}

export function IntegrationSkeleton() {
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      {[...Array(2)].map((_, index) => (
        <Surface key={index} className="p-5">
          <div className="space-y-4">
            <div className="h-5 w-40 animate-pulse rounded bg-muted/60" />
            <div className="h-4 w-full animate-pulse rounded bg-muted/40" />
            <div className="grid gap-4">
              <div className="h-11 w-full animate-pulse rounded-md bg-muted/50" />
              <div className="h-11 w-full animate-pulse rounded-md bg-muted/50" />
              <div className="h-11 w-full animate-pulse rounded-md bg-muted/50" />
            </div>
          </div>
        </Surface>
      ))}
    </div>
  )
}
