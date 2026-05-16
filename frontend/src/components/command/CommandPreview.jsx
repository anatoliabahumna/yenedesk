import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'

export function CommandPreview({ intent, confidence, badges = [], className }) {
  if (!intent && badges.length === 0) return null

  return (
    <div className={cn('flex flex-wrap items-center gap-2', className)} aria-label="Command preview">
      {intent ? <Badge tone="accent">{intent}</Badge> : null}
      {confidence ? <Badge tone={confidence === 'high' ? 'success' : 'warning'}>{confidence}</Badge> : null}
      {badges.map((badge) => (
        <Badge key={badge} tone="neutral">{badge}</Badge>
      ))}
    </div>
  )
}

