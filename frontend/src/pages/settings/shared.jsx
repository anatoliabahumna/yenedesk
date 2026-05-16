import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { getSourceLabel } from './constants'

export function StatusChip({ tone = 'muted', children }) {
  const tones = {
    success: 'border-emerald-500/20 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
    warning: 'border-amber-500/20 bg-amber-500/10 text-amber-700 dark:text-amber-300',
    muted: 'border-border bg-muted text-muted-foreground',
  }

  return (
    <span className={`inline-flex items-center rounded-md border px-2.5 py-1 text-xs font-semibold ${tones[tone]}`}>
      {children}
    </span>
  )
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

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-3">
        <Label htmlFor={id}>{label}</Label>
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
      />
      {meta.length || hint ? (
        <div className="space-y-1 text-xs text-muted-foreground">
          {meta.length ? <p>{meta.join(' · ')}</p> : null}
          {hint ? <p>{hint}</p> : null}
        </div>
      ) : null}
    </div>
  )
}

export function StatusRows({ rows }) {
  return (
    <dl className="divide-y divide-border rounded-xl border border-border bg-background">
      {rows.map((row) => (
        <div key={row.label} className="grid gap-1 px-4 py-3 sm:grid-cols-[11rem_1fr] sm:gap-4">
          <dt className="text-sm font-medium text-foreground">{row.label}</dt>
          <dd className="min-w-0 text-sm text-muted-foreground">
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
        <div key={index} className="surface-panel p-6">
          <div className="space-y-4">
            <div className="h-5 w-40 animate-pulse rounded bg-muted/60" />
            <div className="h-4 w-full animate-pulse rounded bg-muted/40" />
            <div className="grid gap-4">
              <div className="h-11 w-full animate-pulse rounded-md bg-muted/50" />
              <div className="h-11 w-full animate-pulse rounded-md bg-muted/50" />
              <div className="h-11 w-full animate-pulse rounded-md bg-muted/50" />
            </div>
          </div>
        </div>
      ))}
    </div>
  )
}
