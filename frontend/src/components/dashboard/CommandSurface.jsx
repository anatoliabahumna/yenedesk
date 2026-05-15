import { motion, useReducedMotion } from 'framer-motion'
import {
  CloudSun,
  MessageSquareText,
  NotebookPen,
  Plus,
  RefreshCcw,
  Sparkles,
  Terminal,
  Activity
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { SignalReadout } from './SignalReadout'
import { ActionStrip } from './ActionStrip'
import { OrbitalRing } from './OrbitalRing'
import {
  formatCurrency,
  formatLongDate,
  formatNumber,
  formatTime,
} from '@/lib/formatters'

const stagger = {
  animate: { transition: { staggerChildren: 0.08 } },
}

const fadeUp = {
  initial: { opacity: 0, y: 20 },
  animate: { opacity: 1, y: 0, transition: { duration: 0.4, ease: [0.25, 0.46, 0.45, 0.94] } },
}

const drawLine = {
  initial: { pathLength: 0, opacity: 0 },
  animate: { pathLength: 1, opacity: 1, transition: { duration: 1.5, ease: "easeInOut" } }
}

export function CommandSurface({
  currentTime,
  context,
  prioritySections,
  signals,
  onCompleteTask,
  onCapture,
  onAskDesk,
  onRefresh,
  onReview,
}) {
  const prefersReducedMotion = useReducedMotion()
  const MotionDiv = motion.div
  const MotionSection = motion.section

  const mainFocus = prioritySections.now[0]?.content
  const weatherLine = context.weather.temp && context.weather.temp !== '—'
    ? `${context.weather.temp} · ${context.weather.condition}`
    : null

  return (
    <MotionSection
      className="relative overflow-hidden pb-12 pt-6"
      aria-label="Command surface"
      variants={stagger}
      initial={prefersReducedMotion ? false : 'initial'}
      animate="animate"
    >
      {/* Advanced Vector Background */}
      <div className="absolute inset-0 pointer-events-none -z-10 flex items-center justify-center opacity-10 dark:opacity-30 dark:mix-blend-screen">
        <svg className="w-full h-full" viewBox="0 0 800 400" preserveAspectRatio="xMidYMid slice" fill="none" xmlns="http://www.w3.org/2000/svg">
          <motion.path 
            variants={prefersReducedMotion ? {} : drawLine}
            d="M 0 300 Q 200 300 400 200 T 800 100" 
            stroke="hsl(var(--accent-cyan))" 
            strokeWidth="0.5" 
            className="text-[hsl(var(--accent-cyan))]" 
          />
          <motion.path 
            variants={prefersReducedMotion ? {} : drawLine}
            d="M 0 350 Q 300 380 500 250 T 800 150" 
            stroke="hsl(var(--accent-cyan))" 
            strokeWidth="0.2" 
            strokeDasharray="4 4"
            className="text-[hsl(var(--accent-cyan))]" 
          />
        </svg>
      </div>

      <OrbitalRing className="-right-32 -top-32 h-[500px] w-[500px] opacity-[0.05] dark:opacity-15 md:-right-16 md:-top-16 md:h-[600px] md:w-[600px]" />

      {/* ── Ambient bar: date / weather / actions ────── */}
      <MotionDiv variants={fadeUp} className="flex flex-wrap items-end justify-between gap-4 border-b border-border/40 dark:border-border/20 pb-4">
        <div className="flex flex-col gap-1 text-muted-foreground">
          <div className="flex items-center gap-3">
            <Activity className="h-4 w-4 text-primary animate-pulse" aria-hidden="true" />
            <span className="font-data text-xs tracking-widest uppercase text-primary/90">SYS.ONLINE</span>
          </div>
          <div className="flex items-center gap-4 text-sm mt-1">
            <span className="font-data text-base text-foreground font-medium">{formatTime(currentTime)}</span>
            <span className="hidden text-xs sm:inline">{formatLongDate(currentTime)}</span>
            {weatherLine ? (
              <span className="hidden items-center gap-1.5 text-xs md:inline-flex text-muted-foreground font-medium">
                <CloudSun className="h-3.5 w-3.5 text-primary/80" aria-hidden="true" />
                {weatherLine}
              </span>
            ) : null}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button size="sm" variant="outline" className="border-primary/30 dark:border-primary/20 bg-primary/10 dark:bg-primary/5 text-primary hover:bg-primary/20 dark:hover:bg-primary/10 hover:text-primary transition-all rounded-none border-l-2 border-l-primary" onClick={onCapture}>
            <Plus className="h-3.5 w-3.5 mr-1" aria-hidden="true" />
            <span className="hidden sm:inline font-bold tracking-wider text-[10px] uppercase">Capture</span>
          </Button>
          <Button size="sm" variant="ghost" onClick={onAskDesk} title="Ask Your Desk" className="rounded-none hover:bg-primary/15 dark:hover:bg-primary/10 text-foreground/80">
            <Terminal className="h-3.5 w-3.5 mr-1" aria-hidden="true" />
            <span className="hidden sm:inline font-bold tracking-wider text-[10px] uppercase">Ask</span>
          </Button>
          <Button size="sm" variant="ghost" onClick={onReview} title="Weekly review" className="rounded-none hover:bg-primary/15 dark:hover:bg-primary/10 text-foreground/80">
            <NotebookPen className="h-3.5 w-3.5 mr-1" aria-hidden="true" />
            <span className="hidden md:inline font-bold tracking-wider text-[10px] uppercase">Review</span>
          </Button>
          <Button size="icon" variant="ghost" className="h-8 w-8 rounded-none hover:bg-primary/15 dark:hover:bg-primary/10 text-foreground/80" onClick={onRefresh} aria-label="Refresh dashboard">
            <RefreshCcw className="h-3.5 w-3.5" aria-hidden="true" />
          </Button>
        </div>
      </MotionDiv>

      {/* ── Main focus headline ────── */}
      <MotionDiv variants={fadeUp} className="mt-12 md:mt-16 pl-4 border-l-[3px] border-primary/50 relative">
        {mainFocus ? (
          <>
            <div className="flex items-center gap-2 mb-2">
              <span className="h-1.5 w-1.5 bg-primary rounded-full shadow-[0_0_8px_hsl(var(--accent-cyan))]"></span>
              <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-primary">
                Primary Target
              </p>
            </div>
            <h1 className="max-w-4xl font-display text-4xl font-extrabold leading-tight tracking-tighter text-foreground md:text-6xl drop-shadow-sm dark:drop-shadow-md">
              {mainFocus}
            </h1>
          </>
        ) : (
          <>
            <div className="flex items-center gap-2 mb-2">
              <span className="h-1.5 w-1.5 bg-primary/60 rounded-full"></span>
              <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-primary/80">
                Standby Mode
              </p>
            </div>
            <h1 className="max-w-4xl font-display text-4xl font-extrabold leading-tight tracking-tighter text-foreground/90 md:text-5xl">
              Awaiting directive.
            </h1>
          </>
        )}

        {/* Quote — subtle, desktop-only */}
        {context.quote.text ? (
          <p className="mt-4 hidden max-w-xl text-sm font-medium italic text-muted-foreground/80 dark:text-muted-foreground/60 md:block">
            "{context.quote.text}" <span className="not-italic text-xs ml-1 opacity-70">— {context.quote.author || 'Unknown'}</span>
          </p>
        ) : null}
      </MotionDiv>

      {/* ── Dashboard Canvas Core ────── */}
      <div className="mt-12 grid grid-cols-1 lg:grid-cols-12 gap-8">
        
        {/* Left side: Action Strip */}
        <MotionDiv variants={fadeUp} className="lg:col-span-7">
          <div className="flex items-center justify-between border-b border-border/40 dark:border-border/20 pb-2 mb-4">
            <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-muted-foreground">
              Active Operations
            </p>
            <span className="font-data text-[10px] text-primary font-bold">{prioritySections.now.length} ITEMS</span>
          </div>
          <ActionStrip tasks={prioritySections.now} onComplete={onCompleteTask} />
        </MotionDiv>

        {/* Right side: Key Signals */}
        <MotionDiv variants={fadeUp} className="lg:col-span-5 flex flex-col gap-4">
          <div className="flex items-center border-b border-border/40 dark:border-border/20 pb-2 mb-2">
            <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-muted-foreground">
              System Status
            </p>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <SignalReadout
              label="Inbox"
              value={formatNumber(signals.inboxPending)}
              sub="pending triage"
              className="bg-muted/30 dark:bg-muted/10 border border-border/40 dark:border-border/10 p-3 rounded-sm"
            />
            <SignalReadout
              label="Spend"
              value={formatCurrency(signals.spendThisWeek)}
              sub={`${formatNumber(signals.expenseCount)} this week`}
              className="bg-muted/30 dark:bg-muted/10 border border-border/40 dark:border-border/10 p-3 rounded-sm"
            />
            <SignalReadout
              label="Workouts"
              value={formatNumber(signals.workoutCount)}
              sub={`${formatNumber(signals.workoutMinutes)} min`}
              className="bg-muted/30 dark:bg-muted/10 border border-border/40 dark:border-border/10 p-3 rounded-sm hidden sm:block"
            />
            <SignalReadout
              label="Meals"
              value={formatNumber(signals.plannedMeals)}
              sub="planned"
              className="bg-muted/30 dark:bg-muted/10 border border-border/40 dark:border-border/10 p-3 rounded-sm hidden sm:block"
            />
          </div>
        </MotionDiv>
      </div>
    </MotionSection>
  )
}
