import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'

const MotionSection = motion.section
const MotionDiv = motion.div
const MotionUl = motion.ul
const MotionLi = motion.li
const MotionCircle = motion.circle
const MotionPath = motion.path
const MotionSpan = motion.span
import {
  ArrowRight,
  ArrowUpRight,
  Bell,
  Check,
  CheckCircle2,
  ChevronRight,
  CloudSun,
  CornerDownRight,
  Flame,
  Inbox as InboxIcon,
  Loader2,
  MessageSquareText,
  NotebookPen,
  Plus,
  Quote,
  RefreshCcw,
  Sparkles,
  Target,
  Undo2,
  Utensils,
  Wallet,
  Waves,
  Zap,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { SegmentedControl } from '@/components/app/SegmentedControl'
import { useDashboardData } from '@/hooks/useDashboardData'
import { useToast } from '@/components/ui/use-toast'
import { apiJsonRequest, apiRequest } from '@/lib/api'
import {
  formatCurrency,
  formatDateTime,
  formatNumber,
  formatRelativeDate,
  formatTime,
} from '@/lib/formatters'
import { sanitizeRichHtml, stripRichText } from '@/lib/sanitize'
import { cn } from '@/lib/utils'

const CAPTURE_TYPES = [
  { id: 'note', label: 'Note' },
  { id: 'journal', label: 'Journal' },
  { id: 'reminder', label: 'Reminder' },
  { id: 'focus', label: 'Focus' },
  { id: 'task', label: 'Task' },
]

const QUICK_CAPTURE_CHIPS = [
  { id: 'focus', label: 'Focus', icon: Target },
  { id: 'task', label: 'Task', icon: CheckCircle2 },
  { id: 'reminder', label: 'Reminder', icon: Bell },
  { id: 'note', label: 'Note', icon: NotebookPen },
  { id: 'journal', label: 'Journal', icon: Quote },
]

function buildNoteTitle(kind, title, content) {
  const trimmedTitle = String(title || '').trim()
  if (trimmedTitle) return trimmedTitle

  const firstLine = String(content || '')
    .trim()
    .split(/\n+/)[0]
    .replace(/\s+/g, ' ')
    .slice(0, 80)

  if (firstLine) return firstLine
  return kind === 'journal' ? 'Journal entry' : `Quick note · ${formatDateTime(new Date())}`
}

// ─────────────────────────────────────────────────────────────────────────────
// Vector visuals
// ─────────────────────────────────────────────────────────────────────────────

function OrbitalBackdrop({ reducedMotion }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 800 520"
      preserveAspectRatio="xMidYMid slice"
      className="pointer-events-none absolute inset-0 h-full w-full text-primary"
    >
      <defs>
        <radialGradient id="hero-glow" cx="72%" cy="28%" r="55%">
          <stop offset="0%" stopColor="currentColor" stopOpacity="0.35" />
          <stop offset="60%" stopColor="currentColor" stopOpacity="0.04" />
          <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="hero-trace" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="currentColor" stopOpacity="0" />
          <stop offset="50%" stopColor="currentColor" stopOpacity="0.7" />
          <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
        </linearGradient>
      </defs>

      <rect width="800" height="520" fill="url(#hero-glow)" />

      {[150, 230, 320, 420].map((r, idx) => (
        <MotionCircle
          key={r}
          cx="640"
          cy="160"
          r={r}
          fill="none"
          stroke="currentColor"
          strokeOpacity={0.12 - idx * 0.02}
          strokeWidth="1"
          strokeDasharray={idx === 1 ? '4 6' : undefined}
          initial={reducedMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 1.2, delay: 0.2 + idx * 0.08 }}
        />
      ))}

      {!reducedMotion ? (
        <MotionCircle
          cx="640"
          cy="160"
          r="230"
          fill="none"
          stroke="currentColor"
          strokeOpacity="0.5"
          strokeWidth="1.2"
          strokeDasharray="2 1400"
          style={{ transformOrigin: '640px 160px' }}
          animate={{ rotate: 360 }}
          transition={{ repeat: Infinity, duration: 22, ease: 'linear' }}
        />
      ) : null}

      {!reducedMotion ? (
        <MotionCircle
          cx="640"
          cy="160"
          r="320"
          fill="none"
          stroke="currentColor"
          strokeOpacity="0.35"
          strokeWidth="1"
          strokeDasharray="1 1800"
          style={{ transformOrigin: '640px 160px' }}
          animate={{ rotate: -360 }}
          transition={{ repeat: Infinity, duration: 38, ease: 'linear' }}
        />
      ) : null}

      <MotionPath
        d="M0,380 C120,360 200,300 320,320 C440,340 520,400 640,360 C720,330 780,300 800,290"
        fill="none"
        stroke="url(#hero-trace)"
        strokeWidth="1.2"
        initial={reducedMotion ? false : { pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: 1.4, ease: 'easeOut' }}
      />
      <MotionPath
        d="M0,440 C160,420 260,380 420,400 C560,420 640,450 800,420"
        fill="none"
        stroke="currentColor"
        strokeOpacity="0.18"
        strokeWidth="1"
        initial={reducedMotion ? false : { pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: 1.6, ease: 'easeOut', delay: 0.1 }}
      />

      <g stroke="currentColor" strokeOpacity="0.35" fill="none">
        <line x1="600" y1="160" x2="680" y2="160" strokeWidth="1" />
        <line x1="640" y1="120" x2="640" y2="200" strokeWidth="1" />
        <circle cx="640" cy="160" r="3" fill="currentColor" />
      </g>
    </svg>
  )
}

function SparkArea({ series, height = 56, accent = 'currentColor' }) {
  const gradientId = useMemo(() => `spark-${Math.random().toString(36).slice(2, 9)}`, [])
  if (!series || !series.length) return null
  const width = 240
  const max = Math.max(1, ...series.map((p) => p.value))
  const step = series.length > 1 ? width / (series.length - 1) : width
  const points = series.map((point, idx) => {
    const x = idx * step
    const y = height - (point.value / max) * (height - 4) - 2
    return [x, y]
  })

  const linePath = points
    .map(([x, y], idx) => `${idx === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`)
    .join(' ')
  const areaPath = `${linePath} L${width.toFixed(1)},${height} L0,${height} Z`

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      className="h-full w-full"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradientId} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor={accent} stopOpacity="0.45" />
          <stop offset="100%" stopColor={accent} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={areaPath} fill={`url(#${gradientId})`} />
      <path d={linePath} fill="none" stroke={accent} strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" />
      {points.length ? (
        <circle
          cx={points[points.length - 1][0]}
          cy={points[points.length - 1][1]}
          r="2.5"
          fill={accent}
        />
      ) : null}
    </svg>
  )
}

function HeatDots({ series, accent = 'currentColor' }) {
  if (!series || !series.length) return null
  const max = Math.max(1, ...series.map((p) => p.value))
  return (
    <div className="flex h-full items-end gap-1">
      {series.map((point) => {
        const intensity = point.value / max
        const height = 8 + intensity * 32
        return (
          <div
            key={point.date}
            className="flex-1 rounded-sm"
            style={{
              height: `${height}px`,
              backgroundColor: accent,
              opacity: 0.18 + intensity * 0.72,
            }}
            aria-hidden="true"
          />
        )
      })}
    </div>
  )
}

function RadialDial({ value, total, accent = 'currentColor', size = 84 }) {
  const radius = (size - 12) / 2
  const circumference = 2 * Math.PI * radius
  const ratio = total > 0 ? Math.min(1, value / total) : 0
  const dash = ratio * circumference

  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
      <circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        stroke="currentColor"
        strokeOpacity="0.12"
        strokeWidth="3"
      />
      <MotionCircle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        stroke={accent}
        strokeWidth="3"
        strokeLinecap="round"
        strokeDasharray={`${dash} ${circumference}`}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
        initial={{ strokeDasharray: `0 ${circumference}` }}
        animate={{ strokeDasharray: `${dash} ${circumference}` }}
        transition={{ duration: 0.9, ease: 'easeOut' }}
      />
    </svg>
  )
}

function TraceDivider({ label }) {
  return (
    <div className="flex items-center gap-3">
      <span className="mono-label text-muted-foreground">{label}</span>
      <div className="trace-divider h-px flex-1" />
    </div>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// Hero / command surface pieces
// ─────────────────────────────────────────────────────────────────────────────

function AmbientHeader({ now, context }) {
  const weatherLine = context.weather.temp && context.weather.temp !== '—'
    ? `${context.weather.temp} · ${context.weather.condition || 'clear'}`
    : 'Weather offline'

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
      <span className="mono-label text-foreground">
        {formatTime(now)}
      </span>
      <span aria-hidden="true" className="h-1 w-1 rounded-full bg-muted-foreground/40" />
      <span className="mono-label">
        {new Intl.DateTimeFormat(undefined, { weekday: 'long', day: 'numeric', month: 'long' }).format(now)}
      </span>
      <span aria-hidden="true" className="h-1 w-1 rounded-full bg-muted-foreground/40" />
      <span className="flex items-center gap-1.5">
        <CloudSun className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
        <span className="mono-label">{weatherLine}</span>
      </span>
      {context.weather.location ? (
        <>
          <span aria-hidden="true" className="h-1 w-1 rounded-full bg-muted-foreground/40" />
          <span className="mono-label truncate">{context.weather.location}</span>
        </>
      ) : null}
    </div>
  )
}

function CaptureStrip({ value, onChange, onRoute, disabled, chip, setChip, onAsk }) {
  const inputRef = useRef(null)

  useEffect(() => {
    const handler = (event) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'j') {
        event.preventDefault()
        inputRef.current?.focus()
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [])

  return (
    <div className="group relative overflow-hidden rounded-2xl border border-border/60 bg-background/60 backdrop-blur">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-primary/60 to-transparent opacity-60" />
      <div className="flex items-center gap-3 px-4 py-3">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-border/60 bg-background text-primary">
          <Plus className="h-4 w-4" aria-hidden="true" />
        </div>
        <input
          ref={inputRef}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && value.trim()) {
              event.preventDefault()
              onRoute()
            }
          }}
          placeholder="Capture a thought, focus, reminder… press Enter to route"
          className="min-w-0 flex-1 bg-transparent text-sm text-foreground placeholder:text-muted-foreground/70 focus:outline-none"
          aria-label="Universal capture"
        />
        <div className="hidden items-center gap-1 sm:flex">
          <kbd className="rounded border border-border/60 bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">⌘</kbd>
          <kbd className="rounded border border-border/60 bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">J</kbd>
        </div>
        <Button
          size="sm"
          variant="ghost"
          onClick={onAsk}
          className="hidden gap-1.5 text-xs text-muted-foreground hover:text-foreground md:inline-flex"
        >
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          Ask desk
        </Button>
        <Button
          size="sm"
          onClick={onRoute}
          disabled={disabled}
          className="gap-1.5"
        >
          Route
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Button>
      </div>
      <div className="flex flex-wrap items-center gap-1.5 border-t border-border/50 bg-muted/30 px-4 py-2">
        <span className="mono-label text-muted-foreground">Route to</span>
        {QUICK_CAPTURE_CHIPS.map((item) => {
          const Icon = item.icon
          const active = chip === item.id
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setChip(item.id)}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition-colors',
                active
                  ? 'border-primary/50 bg-primary/10 text-primary'
                  : 'border-border/50 bg-background/70 text-muted-foreground hover:text-foreground',
              )}
            >
              <Icon className="h-3 w-3" aria-hidden="true" />
              {item.label}
            </button>
          )
        })}
      </div>
    </div>
  )
}

function PriorityRow({ task, onComplete, index, reducedMotion }) {
  const dueLabel = task.due_date ? formatRelativeDate(task.due_date) : null
  const isFocus = task.type === 'focus'
  const isOverdue = task.due_date && new Date(task.due_date) < new Date(new Date().toDateString())

  return (
    <MotionLi
      layout
      initial={reducedMotion ? false : { opacity: 0, x: -8 }}
      animate={{ opacity: 1, x: 0 }}
      exit={reducedMotion ? { opacity: 0 } : { opacity: 0, x: 8, transition: { duration: 0.15 } }}
      transition={{ duration: 0.3, delay: reducedMotion ? 0 : index * 0.04, ease: 'easeOut' }}
      className="group relative grid grid-cols-[auto_1fr_auto] items-center gap-3 border-b border-border/40 py-2.5 last:border-b-0"
    >
      <button
        type="button"
        onClick={() => onComplete(task.id)}
        aria-label={`Mark "${task.content}" complete`}
        className="flex h-5 w-5 items-center justify-center rounded-full border border-border text-muted-foreground transition-all hover:border-primary hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
      >
        <Check className="h-3 w-3 opacity-0 transition-opacity group-hover:opacity-100" aria-hidden="true" />
      </button>
      <div className="min-w-0">
        <p className="truncate text-sm font-medium text-foreground">{task.content}</p>
        <div className="mt-0.5 flex items-center gap-2 text-[11px] text-muted-foreground">
          {isFocus ? (
            <span className="mono-label inline-flex items-center gap-1 text-primary">
              <Flame className="h-3 w-3" aria-hidden="true" /> Focus
            </span>
          ) : (
            <span className="mono-label">{task.type}</span>
          )}
          {dueLabel ? (
            <>
              <span aria-hidden="true" className="h-0.5 w-0.5 rounded-full bg-muted-foreground/50" />
              <span className={cn('mono-label', isOverdue ? 'text-destructive' : '')}>{dueLabel}</span>
            </>
          ) : null}
        </div>
      </div>
      <span className="mono-label text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100">
        Tap to resolve
      </span>
    </MotionLi>
  )
}

function CommandHero({
  now,
  context,
  prioritySections,
  captureDraft,
  setCaptureDraft,
  onRoute,
  onAsk,
  captureChip,
  setCaptureChip,
  onComplete,
  reducedMotion,
}) {
  const [view, setView] = useState('now')
  const items = view === 'now' ? prioritySections.now : view === 'later' ? prioritySections.later : prioritySections.done
  const mainFocus = prioritySections.now[0] || prioritySections.later[0] || null
  const completedToday = prioritySections.done.length

  return (
    <MotionSection
      layout
      initial={reducedMotion ? false : { opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
      className="relative overflow-hidden rounded-3xl border border-border/60 bg-card/50 shadow-sm ring-1 ring-black/[0.02] dark:bg-card/40 dark:ring-white/[0.03]"
    >
      <div className="absolute inset-0 console-grid opacity-60" aria-hidden="true" />
      <OrbitalBackdrop reducedMotion={reducedMotion} />

      <div className="relative grid gap-8 p-6 md:p-8 lg:grid-cols-[1.3fr_1fr] lg:gap-10 lg:p-10">
        <div className="space-y-6">
          <AmbientHeader now={now} context={context} />

          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <span className="mono-label text-primary">● Live</span>
              <span className="mono-label text-muted-foreground">Command Surface</span>
            </div>
            <h1 className="font-display text-4xl font-semibold leading-[1.02] tracking-tight text-foreground sm:text-5xl md:text-6xl">
              {getGreeting(now)},<br />
              <span className="text-muted-foreground/80">{getDayPhrase(now)}</span>
            </h1>
            {mainFocus ? (
              <div className="flex items-start gap-3 border-l-2 border-primary/60 pl-4">
                <div className="min-w-0">
                  <span className="mono-label text-primary">Primary focus</span>
                  <p className="mt-1 text-pretty text-lg font-medium leading-snug text-foreground">
                    {mainFocus.content}
                  </p>
                </div>
              </div>
            ) : (
              <p className="text-pretty text-base leading-relaxed text-muted-foreground">
                Nothing marked as primary focus. Drop a line below to set the tone for the day.
              </p>
            )}
          </div>

          <CaptureStrip
            value={captureDraft}
            onChange={setCaptureDraft}
            onRoute={onRoute}
            disabled={!captureDraft.trim()}
            chip={captureChip}
            setChip={setCaptureChip}
            onAsk={onAsk}
          />

          <div className="flex flex-wrap items-center gap-5 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-primary/60 opacity-75" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-primary" />
              </span>
              <span className="mono-label">{prioritySections.now.length} urgent</span>
            </span>
            <span className="mono-label">{prioritySections.later.length} queued</span>
            <span className="mono-label">{completedToday} resolved today</span>
            <span className="mono-label">{context.quote.author ? `“${context.quote.author}”` : ''}</span>
          </div>
        </div>

        <div className="relative">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-1 rounded-full border border-border/60 bg-background/80 p-0.5 backdrop-blur">
              {[
                { id: 'now', label: 'Now', count: prioritySections.now.length },
                { id: 'later', label: 'Later', count: prioritySections.later.length },
                { id: 'done', label: 'Done', count: prioritySections.done.length },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setView(tab.id)}
                  className={cn(
                    'relative inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-colors',
                    view === tab.id ? 'text-primary-foreground' : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  {view === tab.id ? (
                    <MotionSpan
                      layoutId="priority-pill"
                      className="absolute inset-0 rounded-full bg-primary"
                      transition={{ type: 'spring', bounce: 0.15, duration: 0.5 }}
                    />
                  ) : null}
                  <span className="relative">{tab.label}</span>
                  <span className={cn('relative mono-label', view === tab.id ? 'opacity-80' : 'opacity-60')}>
                    {tab.count}
                  </span>
                </button>
              ))}
            </div>
            <span className="mono-label text-muted-foreground">Priority stack</span>
          </div>

          <div className="mt-4 rounded-2xl border border-border/60 bg-background/70 p-4 backdrop-blur">
            <AnimatePresence mode="popLayout" initial={false}>
              {items.length ? (
                <MotionUl layout key={view} className="list-none">
                  {items.slice(0, 6).map((task, idx) => (
                    <PriorityRow
                      key={task.id}
                      task={task}
                      index={idx}
                      onComplete={onComplete}
                      reducedMotion={reducedMotion}
                    />
                  ))}
                </MotionUl>
              ) : (
                <MotionDiv
                  key={`${view}-empty`}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="flex h-40 flex-col items-center justify-center text-center"
                >
                  <div className="flex h-10 w-10 items-center justify-center rounded-full border border-dashed border-border text-muted-foreground">
                    <Zap className="h-4 w-4" aria-hidden="true" />
                  </div>
                  <p className="mt-3 text-sm text-muted-foreground">
                    {view === 'now'
                      ? 'Nothing urgent. Reclaim the hour.'
                      : view === 'later'
                        ? 'Backlog is clear. Capture something new.'
                        : 'Complete your first task to fill this lane.'}
                  </p>
                </MotionDiv>
              )}
            </AnimatePresence>
          </div>
        </div>
      </div>
    </MotionSection>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// Signal constellation
// ─────────────────────────────────────────────────────────────────────────────

function SignalBlock({ label, value, subtitle, trend, children, icon: Icon, tone = 'default' }) {
  const trendBadge = trend ? (
    <span
      className={cn(
        'mono-label inline-flex items-center gap-1 rounded-full border px-2 py-0.5',
        trend.direction === 'up'
          ? tone === 'warn'
            ? 'border-destructive/40 bg-destructive/5 text-destructive'
            : 'border-primary/40 bg-primary/10 text-primary'
          : 'border-border/60 bg-muted text-muted-foreground',
      )}
    >
      {trend.direction === 'up' ? '↑' : '↓'}
      {trend.label}
    </span>
  ) : null

  return (
    <div className="group relative flex min-w-0 flex-col gap-3 py-5">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          {Icon ? <Icon className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" /> : null}
          <span className="mono-label text-muted-foreground">{label}</span>
        </div>
        {trendBadge}
      </div>
      <div className="flex items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="font-display text-3xl font-semibold leading-none tracking-tight text-foreground">
            {value}
          </p>
          {subtitle ? (
            <p className="mt-1 truncate text-xs text-muted-foreground">{subtitle}</p>
          ) : null}
        </div>
        <div className="h-12 w-28 shrink-0 text-primary">{children}</div>
      </div>
    </div>
  )
}

function SignalConstellation({ signals, reducedMotion }) {
  const spendSeries = signals.series?.spend || []
  const workoutSeries = signals.series?.workouts || []
  const inboxSeries = signals.series?.inbox || []

  const spendTrend = computeTrend(spendSeries)
  const workoutTrend = computeTrend(workoutSeries)
  const inboxTrend = computeTrend(inboxSeries)

  return (
    <MotionSection
      initial={reducedMotion ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, delay: 0.1 }}
      className="space-y-3"
    >
      <TraceDivider label="Signals · 14 day window" />
      <div className="grid grid-cols-1 divide-y divide-border/50 rounded-2xl border border-border/50 bg-background/40 px-5 sm:grid-cols-2 sm:divide-x sm:divide-y-0 lg:grid-cols-4">
        <SignalBlock
          icon={Wallet}
          label="Spend"
          value={formatCurrency(signals.spendThisWeek)}
          subtitle={`${formatNumber(signals.expenseCount)} entries this week`}
          trend={spendTrend}
          tone={spendTrend?.direction === 'up' ? 'warn' : 'default'}
        >
          <SparkArea series={spendSeries} accent="currentColor" />
        </SignalBlock>
        <SignalBlock
          icon={Flame}
          label="Training"
          value={`${formatNumber(signals.workoutMinutes)}m`}
          subtitle={`${formatNumber(signals.workoutCount)} sessions in 14d`}
          trend={workoutTrend}
        >
          <HeatDots series={workoutSeries} accent="hsl(var(--primary))" />
        </SignalBlock>
        <SignalBlock
          icon={Utensils}
          label="Meals planned"
          value={formatNumber(signals.plannedMeals)}
          subtitle="Coverage next 7 days"
        >
          <div className="flex items-center justify-end gap-3">
            <RadialDial
              value={signals.plannedMeals}
              total={21}
              accent="hsl(var(--primary))"
              size={52}
            />
            <div className="mono-label text-muted-foreground">
              {Math.round(Math.min(1, signals.plannedMeals / 21) * 100)}%
            </div>
          </div>
        </SignalBlock>
        <SignalBlock
          icon={InboxIcon}
          label="Inbox backlog"
          value={formatNumber(signals.inboxPending)}
          subtitle="Pending triage"
          trend={inboxTrend}
          tone={inboxTrend?.direction === 'up' ? 'warn' : 'default'}
        >
          <SparkArea series={inboxSeries} accent="currentColor" />
        </SignalBlock>
      </div>
    </MotionSection>
  )
}

function computeTrend(series) {
  if (!series || series.length < 4) return null
  const half = Math.floor(series.length / 2)
  const first = series.slice(0, half).reduce((sum, p) => sum + p.value, 0)
  const second = series.slice(half).reduce((sum, p) => sum + p.value, 0)
  if (first === 0 && second === 0) return null
  const delta = second - first
  const base = Math.max(1, first)
  const pct = Math.round((delta / base) * 100)
  if (Math.abs(pct) < 3) return null
  return {
    direction: pct > 0 ? 'up' : 'down',
    label: `${Math.abs(pct)}%`,
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Triage queue
// ─────────────────────────────────────────────────────────────────────────────

function TriageQueue({ pending, onConfirm, onDefer, busyId, onOpenAll, reducedMotion }) {
  const visible = pending.slice(0, 4)

  return (
    <MotionSection
      layout
      initial={reducedMotion ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, delay: 0.15 }}
      className="space-y-3"
    >
      <div className="flex items-end justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <InboxIcon className="h-4 w-4 text-primary" aria-hidden="true" />
            <span className="mono-label text-muted-foreground">Inbox · live triage</span>
          </div>
          <h2 className="font-display text-xl font-semibold tracking-tight text-foreground">
            {pending.length
              ? `${pending.length} capture${pending.length === 1 ? '' : 's'} awaiting decision`
              : 'Triage queue is clear'}
          </h2>
        </div>
        <Button variant="ghost" size="sm" onClick={onOpenAll} className="gap-1.5">
          Open inbox
          <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Button>
      </div>

      {visible.length ? (
        <div className="divide-y divide-border/50 rounded-2xl border border-border/50 bg-background/40">
          <AnimatePresence initial={false}>
            {visible.map((item, idx) => (
              <MotionDiv
                key={item.id}
                layout
                initial={reducedMotion ? false : { opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reducedMotion ? { opacity: 0 } : { opacity: 0, x: 12 }}
                transition={{ duration: 0.25, delay: reducedMotion ? 0 : idx * 0.04 }}
                className="group grid grid-cols-[auto_1fr_auto] items-center gap-4 px-4 py-3"
              >
                <span className="mono-label text-muted-foreground">
                  #{String(idx + 1).padStart(2, '0')}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-foreground">{item.raw_text}</p>
                  <div className="mt-0.5 flex items-center gap-2 text-[11px] text-muted-foreground">
                    <span className="mono-label">{item.provider || 'capture'}</span>
                    <span aria-hidden="true" className="h-0.5 w-0.5 rounded-full bg-muted-foreground/40" />
                    <span>{formatDateTime(item.created_at)}</span>
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => onDefer(item.id)}
                    className="gap-1.5 text-muted-foreground hover:text-foreground"
                  >
                    <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Review
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => onConfirm(item.id)}
                    disabled={busyId === item.id}
                    className="gap-1.5"
                  >
                    {busyId === item.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    Confirm
                  </Button>
                </div>
              </MotionDiv>
            ))}
          </AnimatePresence>
        </div>
      ) : (
        <div className="flex items-center justify-between rounded-2xl border border-dashed border-border/60 px-5 py-6">
          <div>
            <p className="text-sm font-medium text-foreground">Nothing waiting.</p>
            <p className="text-xs text-muted-foreground">Captures from Telegram and quick entry will surface here in real time.</p>
          </div>
          <Waves className="h-5 w-5 text-primary/60" aria-hidden="true" />
        </div>
      )}
    </MotionSection>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// Memory timeline
// ─────────────────────────────────────────────────────────────────────────────

function MemoryTimeline({ notes, onOpen, reducedMotion }) {
  return (
    <MotionSection
      initial={reducedMotion ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, delay: 0.2 }}
      className="space-y-3"
    >
      <div className="flex items-end justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <NotebookPen className="h-4 w-4 text-primary" aria-hidden="true" />
            <span className="mono-label text-muted-foreground">Memory layer</span>
          </div>
          <h2 className="font-display text-xl font-semibold tracking-tight text-foreground">
            Recent threads
          </h2>
        </div>
        <Button variant="ghost" size="sm" onClick={onOpen} className="gap-1.5">
          All notes
          <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Button>
      </div>

      {notes.length ? (
        <ol className="relative space-y-4 border-l border-border/50 pl-5">
          {notes.map((note, idx) => {
            const preview = stripRichText(note.content || '').trim()
            return (
              <MotionLi
                key={note.id}
                initial={reducedMotion ? false : { opacity: 0, x: -6 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.3, delay: reducedMotion ? 0 : idx * 0.05 }}
                className="group relative"
              >
                <span
                  aria-hidden="true"
                  className="absolute -left-[23px] top-1.5 flex h-3 w-3 items-center justify-center rounded-full border border-border bg-background"
                >
                  <span className="h-1.5 w-1.5 rounded-full bg-primary/70" />
                </span>
                <div className="flex items-baseline gap-3">
                  <span className="mono-label text-muted-foreground">
                    {note.kind === 'journal' ? 'Journal' : 'Note'}
                  </span>
                  <span className="mono-label text-muted-foreground/70">
                    {formatDateTime(note.updated_at || note.created_at)}
                  </span>
                </div>
                <h3 className="mt-1 text-sm font-semibold leading-snug text-foreground">
                  {note.title}
                </h3>
                {preview ? (
                  <p className="mt-1 line-clamp-2 text-sm leading-relaxed text-muted-foreground">
                    {preview}
                  </p>
                ) : null}
              </MotionLi>
            )
          })}
        </ol>
      ) : (
        <div className="rounded-2xl border border-dashed border-border/60 px-5 py-8 text-center">
          <CornerDownRight className="mx-auto h-5 w-5 text-muted-foreground" aria-hidden="true" />
          <p className="mt-2 text-sm text-muted-foreground">Nothing captured yet. Use the command strip above.</p>
        </div>
      )}
    </MotionSection>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// Dialogs (capture + ask) – retained structure
// ─────────────────────────────────────────────────────────────────────────────

function UniversalCaptureDialog({
  open,
  onOpenChange,
  initialContent,
  initialType,
  onSave,
  isSaving,
}) {
  const [captureType, setCaptureType] = useState(initialType || 'note')
  const [title, setTitle] = useState('')
  const [content, setContent] = useState(initialContent || '')
  const [dueDate, setDueDate] = useState('')

  const resetForm = () => {
    setCaptureType(initialType || 'note')
    setTitle('')
    setContent('')
    setDueDate('')
  }

  const handleOpenChange = (nextOpen) => {
    if (!nextOpen) {
      resetForm()
    } else {
      if (initialContent) setContent(initialContent)
      if (initialType) setCaptureType(initialType)
    }
    onOpenChange(nextOpen)
  }

  const showTitle = captureType === 'note' || captureType === 'journal'
  const showDueDate = captureType === 'reminder' || captureType === 'task'

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Universal capture</DialogTitle>
          <DialogDescription>
            Capture a note, journal entry, reminder, or task without leaving the console.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <SegmentedControl items={CAPTURE_TYPES} value={captureType} onChange={setCaptureType} className="w-full" />

          {showTitle ? (
            <Input
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder={captureType === 'journal' ? 'Journal title' : 'Note title'}
            />
          ) : null}

          <Textarea
            value={content}
            onChange={(event) => setContent(event.target.value)}
            placeholder="Capture the thought, reminder, or task here…"
            className="min-h-[180px]"
          />

          {showDueDate ? (
            <Input
              type="date"
              value={dueDate}
              onChange={(event) => setDueDate(event.target.value)}
            />
          ) : null}
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => handleOpenChange(false)}>
            Cancel
          </Button>
          <Button
            type="button"
            disabled={isSaving || !content.trim()}
            onClick={async () => {
              const payload = { captureType, title, content, dueDate }
              const success = await onSave(payload)
              if (success) {
                resetForm()
                onOpenChange(false)
              }
            }}
          >
            {isSaving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Plus className="h-4 w-4" aria-hidden="true" />}
            Save capture
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function AskDeskDialog({ open, onOpenChange, onAsk, isAsking, answer, question, setQuestion }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Ask your desk</DialogTitle>
          <DialogDescription>
            Query reminders, notes, workouts, meals, or spending against your live workspace.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <Textarea
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            placeholder="What did I spend this week?"
            className="min-h-[120px]"
          />

          {answer ? (
            <div className="rounded-2xl border border-border/60 bg-muted/30 px-4 py-4">
              <p className="mono-label text-muted-foreground">Answer</p>
              <p className="mt-2 whitespace-pre-wrap text-sm text-foreground">{answer}</p>
            </div>
          ) : null}
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Close
          </Button>
          <Button type="button" disabled={isAsking || !question.trim()} onClick={onAsk}>
            {isAsking ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Sparkles className="h-4 w-4" aria-hidden="true" />}
            Ask
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────

function getGreeting(date) {
  const h = date.getHours()
  if (h < 5) return 'Still up'
  if (h < 12) return 'Good morning'
  if (h < 17) return 'Good afternoon'
  if (h < 21) return 'Good evening'
  return 'Good night'
}

function getDayPhrase(date) {
  return new Intl.DateTimeFormat(undefined, { weekday: 'long' }).format(date) + '.'
}

// ─────────────────────────────────────────────────────────────────────────────
// Page
// ─────────────────────────────────────────────────────────────────────────────

export default function Home() {
  const navigate = useNavigate()
  const { toast } = useToast()
  const prefersReducedMotion = useReducedMotion()
  const {
    context,
    prioritySections,
    recentNotes,
    dailyNote,
    inbox,
    signals,
    isLoading,
    error,
    refresh,
  } = useDashboardData()
  const [currentTime, setCurrentTime] = useState(() => new Date())

  const [captureOpen, setCaptureOpen] = useState(false)
  const [captureSeed, setCaptureSeed] = useState('')
  const [captureTypeSeed, setCaptureTypeSeed] = useState('note')
  const [captureDraft, setCaptureDraft] = useState('')
  const [captureChip, setCaptureChip] = useState('note')
  const [isSavingCapture, setIsSavingCapture] = useState(false)
  const [askOpen, setAskOpen] = useState(false)
  const [askQuestion, setAskQuestion] = useState('')
  const [askAnswer, setAskAnswer] = useState('')
  const [isAsking, setIsAsking] = useState(false)
  const [busyIngestionId, setBusyIngestionId] = useState(null)

  useEffect(() => {
    const intervalId = window.setInterval(() => setCurrentTime(new Date()), 1000)
    return () => window.clearInterval(intervalId)
  }, [])

  const handleCompleteTask = async (taskId) => {
    try {
      await apiRequest(`/api/tasks/${taskId}/toggle`, { method: 'PUT' }, 'Failed to update task')
      toast.success('Task updated')
      await refresh()
    } catch (taskError) {
      toast.error('Task update failed', taskError.message)
    }
  }

  const handleSaveCapture = async ({ captureType, title, content, dueDate }) => {
    try {
      setIsSavingCapture(true)

      if (captureType === 'note' || captureType === 'journal') {
        await apiJsonRequest(
          '/api/notes',
          {
            method: 'POST',
            body: {
              title: buildNoteTitle(captureType, title, content),
              content: sanitizeRichHtml(content),
              kind: captureType,
            },
          },
          'Failed to save note',
        )
      } else {
        const taskType =
          captureType === 'reminder'
            ? 'reminder'
            : captureType === 'focus'
              ? 'focus'
              : 'general'

        await apiJsonRequest(
          '/api/tasks',
          {
            method: 'POST',
            body: {
              content: content.trim(),
              type: taskType,
              due_date: dueDate || null,
            },
          },
          'Failed to save task',
        )
      }

      setCaptureDraft('')
      setCaptureSeed('')
      toast.success('Capture saved')
      await refresh()
      return true
    } catch (captureError) {
      toast.error('Capture failed', captureError.message)
      return false
    } finally {
      setIsSavingCapture(false)
    }
  }

  const handleAskDesk = async () => {
    try {
      setIsAsking(true)
      setAskAnswer('')
      const data = await apiJsonRequest(
        '/api/dashboard/ask',
        { method: 'POST', body: { question: askQuestion } },
        'Failed to ask your desk',
      )
      setAskAnswer(data.reply || 'No answer returned.')
    } catch (askError) {
      toast.error('Desk query failed', askError.message)
    } finally {
      setIsAsking(false)
    }
  }

  const handleConfirmIngestion = async (ingestionId) => {
    try {
      setBusyIngestionId(ingestionId)
      await apiJsonRequest(`/api/inbox/${ingestionId}/confirm`, { method: 'POST' }, 'Failed to confirm capture')
      toast.success('Capture applied')
      await refresh()
    } catch (ingestionError) {
      toast.error('Apply failed', ingestionError.message)
    } finally {
      setBusyIngestionId(null)
    }
  }

  const handleRouteCapture = () => {
    if (!captureDraft.trim()) return
    setCaptureSeed(captureDraft)
    setCaptureTypeSeed(captureChip)
    setCaptureOpen(true)
  }

  const hasDailyQuote = Boolean(context.quote.text)

  if (isLoading) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    )
  }

  return (
    <div className="space-y-8 md:space-y-10">
      {/* Meta bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 mono-label text-muted-foreground">
          <span>Yene · Console</span>
          <span aria-hidden="true" className="h-0.5 w-0.5 rounded-full bg-muted-foreground/40" />
          <span>v.daily</span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <Button variant="ghost" size="sm" onClick={() => setAskOpen(true)} className="gap-1.5">
            <MessageSquareText className="h-3.5 w-3.5" aria-hidden="true" />
            Ask desk
          </Button>
          <Button variant="ghost" size="sm" onClick={() => navigate('/review')} className="gap-1.5">
            <NotebookPen className="h-3.5 w-3.5" aria-hidden="true" />
            Review week
            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Button>
          <Button variant="ghost" size="icon" onClick={() => refresh()} aria-label="Refresh" className="h-8 w-8">
            <RefreshCcw className="h-3.5 w-3.5" aria-hidden="true" />
          </Button>
        </div>
      </div>

      {/* Hero / command surface */}
      <CommandHero
        now={currentTime}
        context={context}
        prioritySections={prioritySections}
        captureDraft={captureDraft}
        setCaptureDraft={setCaptureDraft}
        onRoute={handleRouteCapture}
        onAsk={() => setAskOpen(true)}
        captureChip={captureChip}
        setCaptureChip={setCaptureChip}
        onComplete={handleCompleteTask}
        reducedMotion={prefersReducedMotion}
      />

      {error ? (
        <div className="flex items-start gap-3 rounded-xl border border-destructive/20 bg-destructive/5 px-4 py-3 text-sm text-destructive">
          <span className="mono-label">Warning</span>
          <span>Some signals could not be loaded. Trends may be incomplete.</span>
        </div>
      ) : null}

      {/* Signal constellation */}
      <SignalConstellation signals={signals} reducedMotion={prefersReducedMotion} />

      {/* Lower grid: triage + memory */}
      <div className="grid gap-8 lg:grid-cols-[1.15fr_1fr] lg:gap-10">
        <TriageQueue
          pending={inbox.pending}
          onConfirm={handleConfirmIngestion}
          onDefer={() => navigate('/inbox')}
          busyId={busyIngestionId}
          onOpenAll={() => navigate('/inbox')}
          reducedMotion={prefersReducedMotion}
        />
        <MemoryTimeline
          notes={recentNotes}
          onOpen={() => navigate('/notes')}
          reducedMotion={prefersReducedMotion}
        />
      </div>

      {/* Ambient footer: daily note + quote */}
      <MotionSection
        initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, delay: 0.25 }}
        className="grid gap-6 lg:grid-cols-[1.3fr_1fr]"
      >
        <div className="relative overflow-hidden rounded-2xl border border-border/50 bg-background/40 p-5">
          <div className="flex items-center justify-between gap-3">
            <span className="mono-label text-muted-foreground">Daily thread</span>
            {dailyNote ? (
              <span className="mono-label text-muted-foreground/80">
                {formatDateTime(dailyNote.updated_at || dailyNote.created_at)}
              </span>
            ) : null}
          </div>
          {dailyNote ? (
            <>
              <h3 className="mt-2 font-display text-xl font-semibold leading-snug tracking-tight text-foreground">
                {dailyNote.title}
              </h3>
              <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-muted-foreground">
                {stripRichText(dailyNote.content || '').trim() || 'No preview available.'}
              </p>
            </>
          ) : (
            <p className="mt-2 text-sm text-muted-foreground">
              No journal thread today. Start one from the capture strip above.
            </p>
          )}
          <div className="mt-4">
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setCaptureTypeSeed('journal')
                setCaptureSeed(captureDraft)
                setCaptureOpen(true)
              }}
              className="gap-1.5"
            >
              <NotebookPen className="h-3.5 w-3.5" aria-hidden="true" />
              Continue thread
            </Button>
          </div>
        </div>
        <div className="relative overflow-hidden rounded-2xl border border-border/50 bg-gradient-to-br from-background/60 to-muted/30 p-5">
          <svg
            aria-hidden="true"
            viewBox="0 0 400 160"
            preserveAspectRatio="none"
            className="pointer-events-none absolute inset-0 h-full w-full text-primary"
          >
            <MotionPath
              d="M0,120 Q60,60 120,110 T240,100 T360,80 T400,70"
              fill="none"
              stroke="currentColor"
              strokeOpacity="0.25"
              strokeWidth="1"
              initial={prefersReducedMotion ? false : { pathLength: 0 }}
              animate={{ pathLength: 1 }}
              transition={{ duration: 1.2, ease: 'easeOut' }}
            />
          </svg>
          <div className="relative">
            <Quote className="h-5 w-5 text-primary" aria-hidden="true" />
            <blockquote className="mt-3 text-pretty text-base leading-relaxed text-foreground">
              {hasDailyQuote ? context.quote.text : 'Stay close to what matters, and let the noise wait.'}
            </blockquote>
            <div className="mt-3 flex items-center justify-between">
              <div className="mono-label text-muted-foreground">
                — {context.quote.author || 'Yene Desk'}
              </div>
              {context.quote.sourceUrl ? (
                <a
                  href={context.quote.sourceUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="mono-label text-muted-foreground underline decoration-border underline-offset-4 transition-colors hover:text-foreground"
                >
                  {context.quote.source || 'source'}
                </a>
              ) : null}
            </div>
          </div>
        </div>
      </MotionSection>

      <UniversalCaptureDialog
        open={captureOpen}
        onOpenChange={setCaptureOpen}
        initialContent={captureSeed}
        initialType={captureTypeSeed}
        onSave={handleSaveCapture}
        isSaving={isSavingCapture}
      />

      <AskDeskDialog
        open={askOpen}
        onOpenChange={setAskOpen}
        onAsk={handleAskDesk}
        isAsking={isAsking}
        answer={askAnswer}
        question={askQuestion}
        setQuestion={setAskQuestion}
      />
    </div>
  )
}
