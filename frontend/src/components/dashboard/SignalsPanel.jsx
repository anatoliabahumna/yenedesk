import { useMemo } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { AreaChart, Area, ResponsiveContainer } from 'recharts'
import { formatCurrency, formatNumber } from '@/lib/formatters'

const fadeUp = {
  initial: { opacity: 0, y: 12 },
  animate: { opacity: 1, y: 0, transition: { duration: 0.4, ease: [0.25, 0.46, 0.45, 0.94] } },
}

/* ── Radial progress ring (SVG) ───────────────────── */
function RadialProgress({ value, max, label, sub, size = 64, strokeWidth = 3 }) {
  const radius = (size - strokeWidth) / 2
  const circumference = 2 * Math.PI * radius
  const progress = max > 0 ? Math.min(value / max, 1) : 0
  const offset = circumference * (1 - progress)

  return (
    <div className="flex flex-col items-start gap-3">
      <div className="relative">
        <svg width={size} height={size} className="shrink-0 -rotate-90 drop-shadow-[0_0_2px_hsl(var(--accent-cyan))]">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="currentColor"
            strokeWidth={strokeWidth}
            className="text-border/40 dark:text-border/20"
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="currentColor"
            strokeWidth={strokeWidth}
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            strokeLinecap="round"
            className="text-primary transition-all duration-1000 ease-out"
          />
        </svg>
        <div className="absolute inset-0 flex items-center justify-center font-data text-xs text-primary font-bold">
          {Math.round(progress * 100)}%
        </div>
      </div>
      <div>
        <p className="font-data text-lg font-bold text-foreground tracking-tight">{label}</p>
        <p className="text-[10px] uppercase tracking-widest text-muted-foreground">{sub}</p>
      </div>
    </div>
  )
}

/* ── Week heatmap strip ───────────────────────────── */
function WeekHeatmap({ mealsByDay, todayIndex }) {
  const days = ['M', 'T', 'W', 'T', 'F', 'S', 'S']

  return (
    <div className="flex flex-col gap-2">
      <div className="flex gap-1.5">
        {days.map((day, i) => {
          const hasData = mealsByDay[i]
          const isToday = i === todayIndex

          return (
            <div key={`${day}-${i}`} className="group relative flex flex-col items-center">
              <div
                className={`h-8 w-6 transition-all duration-300 ${
                  hasData
                    ? isToday
                      ? 'bg-primary shadow-[0_0_8px_hsl(var(--accent-cyan))]'
                      : 'bg-primary/50'
                    : isToday
                      ? 'border-2 border-primary/50 bg-transparent'
                      : 'border border-border/40 dark:border-border/20 bg-transparent'
                }`}
              />
              <span
                className={`mt-1 text-[9px] uppercase font-data ${
                  isToday ? 'font-bold text-primary' : 'text-muted-foreground/80 dark:text-muted-foreground/60'
                }`}
              >
                {day}
              </span>
            </div>
          )
        })}
      </div>
    </div>
  )
}

/* ── Sparkline (Recharts Area) ─────────────────────── */
function AdvancedSparkline({ data, dataKey = 'amount', height = 64 }) {
  if (!data.length) {
    return (
      <div className="flex h-16 items-center text-xs font-data text-muted-foreground/70 border-b border-border/30">
        // NO TELEMETRY DATA
      </div>
    )
  }

  return (
    <div className="relative">
      <div className="absolute inset-0 bg-[linear-gradient(to_right,hsl(var(--accent-cyan)/0.1)_1px,transparent_1px),linear-gradient(to_bottom,hsl(var(--accent-cyan)/0.1)_1px,transparent_1px)] bg-[size:10px_10px] opacity-30 pointer-events-none dark:mix-blend-screen mask-image:linear-gradient(to_bottom,white,transparent)"></div>
      <ResponsiveContainer
        width="100%"
        height={height}
        minWidth={1}
        minHeight={1}
        initialDimension={{ width: 1, height }}
      >
        <AreaChart data={data} margin={{ top: 2, right: 0, bottom: 2, left: 0 }}>
          <defs>
            <linearGradient id="sparkGradAdv" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="hsl(var(--accent-cyan))" stopOpacity={0.4} />
              <stop offset="100%" stopColor="hsl(var(--accent-cyan))" stopOpacity={0.0} />
            </linearGradient>
          </defs>
          <Area
            type="step"
            dataKey={dataKey}
            stroke="hsl(var(--accent-cyan))"
            strokeWidth={1.5}
            fill="url(#sparkGradAdv)"
            dot={{ r: 1.5, fill: "hsl(var(--accent-cyan))", strokeWidth: 0 }}
            isAnimationActive={true}
            animationDuration={1000}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  )
}

/* ── Signals Panel (main export) ──────────────────── */
export function SignalsPanel({ signals }) {
  const prefersReducedMotion = useReducedMotion()
  const MotionDiv = motion.div

  const todayIndex = useMemo(() => {
    const day = new Date().getDay()
    return day === 0 ? 6 : day - 1 // Mon=0 ... Sun=6
  }, [])

  return (
    <MotionDiv
      className="grid gap-0 border border-primary/30 dark:border-primary/20 bg-muted/30 dark:bg-muted/5 md:grid-cols-2 lg:grid-cols-4 relative"
      initial={prefersReducedMotion ? false : 'initial'}
      animate="animate"
      variants={{ animate: { transition: { staggerChildren: 0.1 } } }}
    >
      {/* Corner crosshairs for a tactical feel */}
      <div className="absolute -top-[1px] -left-[1px] w-2 h-2 border-t-2 border-l-2 border-primary z-10"></div>
      <div className="absolute -top-[1px] -right-[1px] w-2 h-2 border-t-2 border-r-2 border-primary z-10"></div>
      <div className="absolute -bottom-[1px] -left-[1px] w-2 h-2 border-b-2 border-l-2 border-primary z-10"></div>
      <div className="absolute -bottom-[1px] -right-[1px] w-2 h-2 border-b-2 border-r-2 border-primary z-10"></div>

      {/* Spend trend */}
      <MotionDiv variants={fadeUp} className="p-5 md:p-6 border-b border-primary/20 dark:border-primary/10 lg:border-b-0 lg:border-r relative">
        <div className="flex justify-between items-start mb-4">
          <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-primary/90">
            Capital Outflow
          </p>
          <span className="font-data text-[10px] text-foreground/80 bg-primary/10 px-1.5 py-0.5 border border-primary/30">7D</span>
        </div>
        <AdvancedSparkline data={signals.dailySpend || []} />
        <div className="mt-4 flex items-end justify-between">
          <p className="font-data text-2xl font-bold tracking-tight text-foreground">
            {formatCurrency(signals.spendThisWeek)}
          </p>
          <p className="text-[10px] uppercase font-bold tracking-widest text-muted-foreground">Total</p>
        </div>
      </MotionDiv>

      {/* Workout progress */}
      <MotionDiv variants={fadeUp} className="p-5 md:p-6 border-b border-primary/20 dark:border-primary/10 lg:border-b-0 lg:border-r bg-gradient-to-br from-transparent to-primary/[0.04]">
        <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-primary/90 mb-6">
          Physical Telemetry
        </p>
        <RadialProgress
          value={signals.workoutCount}
          max={signals.workoutTarget || 5}
          label={`${formatNumber(signals.workoutCount)} / ${formatNumber(signals.workoutTarget || 5)}`}
          sub={`${formatNumber(signals.workoutMinutes)} min logged`}
        />
      </MotionDiv>

      {/* Meal planning heatmap */}
      <MotionDiv variants={fadeUp} className="p-5 md:p-6 border-b border-primary/20 dark:border-primary/10 md:border-b-0 md:border-r lg:border-r relative">
        <div className="flex justify-between items-start mb-6">
          <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-primary/90">
            Nutritional Grid
          </p>
        </div>
        <WeekHeatmap mealsByDay={signals.mealsByDay || []} todayIndex={todayIndex} />
        <div className="mt-5 border-t border-primary/20 dark:border-primary/10 pt-3">
          <p className="font-data text-sm font-bold text-foreground">
            {formatNumber(signals.plannedMeals)} <span className="text-[10px] text-muted-foreground font-sans tracking-widest uppercase ml-1">Planned</span>
          </p>
        </div>
      </MotionDiv>

      {/* Inbox backlog */}
      <MotionDiv variants={fadeUp} className="p-5 md:p-6 flex flex-col justify-between bg-primary/[0.04]">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-primary/90 mb-4">
            Ingestion Queue
          </p>
          <div className="flex items-baseline gap-2 mb-4">
            <span className="font-data text-5xl font-bold tracking-tighter text-foreground drop-shadow-[0_0_4px_hsl(var(--accent-cyan)/0.3)]">
              {formatNumber(signals.inboxPending)}
            </span>
          </div>
        </div>
        
        <div>
          <div className="flex justify-between text-[10px] font-bold uppercase tracking-widest mb-1.5">
            <span className="text-foreground/80">Capacity</span>
            <span className={signals.inboxPending > 5 ? 'text-destructive font-bold' : 'text-primary font-bold'}>
              {signals.inboxPending > 5 ? 'CRITICAL' : 'NOMINAL'}
            </span>
          </div>
          <div className="h-1.5 w-full bg-border/40 dark:bg-muted overflow-hidden">
            <div
              className={`h-full transition-all duration-700 ${signals.inboxPending > 5 ? 'bg-destructive' : 'bg-primary'}`}
              style={{ width: `${Math.min((signals.inboxPending / 10) * 100, 100)}%` }}
            />
          </div>
        </div>
      </MotionDiv>
    </MotionDiv>
  )
}
