import { CalendarDays, RefreshCcw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Surface } from '@/components/ui/surface'
import { formatLongDate } from '@/lib/formatters'

function getGreeting(date) {
  const hour = date.getHours()
  if (hour < 12) return 'Good morning'
  if (hour < 18) return 'Good afternoon'
  return 'Good evening'
}

export function TodayBand({ date, weatherLine, quoteText, onRefresh, onReview }) {
  return (
    <Surface aria-label="Today" className="p-5">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
              <CalendarDays className="h-4 w-4" aria-hidden="true" />
              <time dateTime={date.toISOString()}>{formatLongDate(date)}</time>
            </p>
            <h1 className="mt-3 text-3xl font-semibold tracking-tight text-foreground md:text-4xl">
              {getGreeting(date)}.
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
              {weatherLine}
              {quoteText ? ` · ${quoteText}` : ''}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button type="button" variant="outline" size="sm" onClick={onRefresh}>
              <RefreshCcw className="mr-2 h-4 w-4" aria-hidden="true" />
              Refresh
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={onReview}>
              Review
            </Button>
          </div>
        </div>
    </Surface>
  )
}
