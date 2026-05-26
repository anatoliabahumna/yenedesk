import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Dumbbell,
  Inbox as InboxIcon,
  NotebookPen,
  Plus,
  Sparkles,
  Utensils,
  Wallet,
} from 'lucide-react'
import { useDashboardData } from '@/hooks/useDashboardData'
import { useToast } from '@/components/ui/use-toast'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { MetricTile } from '@/components/data/MetricTile'
import { Meter } from '@/components/data/Meter'
import { Sparkline } from '@/components/data/Sparkline'
import {
  formatCompactCurrency,
  formatCompactDuration,
  formatDateKicker,
  formatDateTime,
  formatNumber,
  formatRelativeDate,
} from '@/lib/formatters'
import { sanitizeRichHtml } from '@/lib/sanitize'
import { apiJsonRequest, apiRequest } from '@/lib/api'
import { UniversalCaptureDialog } from './home/QuickActions'
import {
  YDAskBar,
  YDCheck,
  YDKbd,
  YDPill,
  YDSectionTitle,
  YDStat,
  YDTimeChip,
} from '@/components/app/YDPrimitives'

const ROW_FOCUS_CLASS = 'yd-focus-row'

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

function ageInDays(value) {
  if (!value) return 0
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return 0
  return Math.max(0, Math.floor((Date.now() - date.getTime()) / 86_400_000))
}

function progressBetweenHours(date, startHour, endHour) {
  const minutes = date.getHours() * 60 + date.getMinutes()
  const start = startHour * 60
  const end = endHour * 60
  return Math.min(100, Math.max(0, ((minutes - start) / (end - start)) * 100))
}

function dayProgress(date) {
  return ((date.getHours() * 60 + date.getMinutes()) / 1440) * 100
}

function greetingFor(date) {
  const hour = date.getHours()
  if (hour < 12) return 'Good morning.'
  if (hour < 18) return 'Good afternoon.'
  return 'Good evening.'
}

function taskTitle(task) {
  return task?.content || task?.title || 'Untitled task'
}

function taskMeta(task) {
  if (!task) return 'anytime'
  const type = task.type === 'focus' ? 'focus' : task.type === 'reminder' ? 'reminder' : 'task'
  const due = task.due_date ? formatRelativeDate(task.due_date) : 'anytime'
  return `${due} · ${type}`
}

function LoadingShell() {
  return (
    <div className="min-h-screen bg-surface p-6 text-foreground" role="status" aria-live="polite">
      <span className="sr-only">Loading dashboard…</span>
      <div className="border-b border-border/70 pb-5">
        <Skeleton className="h-3 w-32" />
        <Skeleton className="mt-4 h-9 w-72 max-w-full" />
        <Skeleton className="mt-3 h-4 w-96 max-w-full" />
      </div>
      <div className="grid gap-3 py-4 md:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <Skeleton key={index} className="h-24 rounded-md" />
        ))}
      </div>
      <div className="grid min-h-[520px] gap-0 rounded-md border border-border/70 md:grid-cols-[300px_minmax(0,1fr)_280px]">
        <Skeleton className="h-full rounded-none" />
        <Skeleton className="h-full rounded-none" />
        <Skeleton className="h-full rounded-none" />
      </div>
    </div>
  )
}

function ModeTabs({ value, onChange }) {
  const modes = ['Desk', 'Ledger', 'Loops']

  const handleKeyDown = (event) => {
    const currentIndex = modes.findIndex((mode) => mode.toLowerCase() === value)
    const lastIndex = modes.length - 1
    let nextIndex = currentIndex

    if (event.key === 'ArrowRight') nextIndex = currentIndex === lastIndex ? 0 : currentIndex + 1
    if (event.key === 'ArrowLeft') nextIndex = currentIndex <= 0 ? lastIndex : currentIndex - 1
    if (event.key === 'Home') nextIndex = 0
    if (event.key === 'End') nextIndex = lastIndex
    if (nextIndex === currentIndex) return

    event.preventDefault()
    const nextId = modes[nextIndex].toLowerCase()
    onChange(nextId)
    event.currentTarget.querySelector(`[data-mode-tab="${nextId}"]`)?.focus()
  }

  return (
    <div className="inline-flex gap-0.5 rounded-[5px] bg-surface-muted p-0.5 yd-meta" role="tablist" aria-label="Today view" onKeyDown={handleKeyDown}>
      {modes.map((mode) => {
        const id = mode.toLowerCase()
        const active = value === id
        return (
          <button
            key={mode}
            type="button"
            role="tab"
            aria-selected={active}
            aria-controls={`today-${id}-panel`}
            id={`today-${id}-tab`}
            tabIndex={active ? 0 : -1}
            data-mode-tab={id}
            onClick={() => onChange(id)}
            className={`min-h-7 rounded px-2.5 py-1 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 ${active ? 'bg-surface text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}
          >
            {mode}
          </button>
        )
      })}
    </div>
  )
}

function MetricStrip({ signals, insights }) {
  const spendSeries = signals.dailySpend?.map((point) => point.amount) || []
  const mealRatio = insights.meals?.ratioLabel || `${formatNumber(signals.plannedMeals)} planned`

  return (
    <section className="grid gap-3 px-4 py-3 md:grid-cols-2 xl:grid-cols-4" aria-label="Today signals">
      <MetricTile
        label="Inbox"
        value={formatNumber(signals.inboxPending)}
        insight={insights.inbox?.label || 'pending review'}
        accent="finance"
        className="bg-surface/70"
      />
      <MetricTile
        label="Spend"
        value={formatCompactCurrency(signals.spendThisWeek)}
        insight={`${formatNumber(signals.expenseCount)} this week`}
        accent="finance"
        sparkline={<Sparkline values={spendSeries} />}
        className="bg-surface/70"
      />
      <MetricTile
        label="Workouts"
        value={formatCompactDuration(signals.workoutMinutes)}
        insight={insights.fitness?.paceLabel || `${formatNumber(signals.workoutCount)} sessions`}
        accent="fitness"
        meter={<Meter value={signals.workoutMinutes} cap={insights.fitness?.goalMinutes || 150} accent="fitness" />}
        className="bg-surface/70"
      />
      <MetricTile
        label="Meals"
        value={formatNumber(signals.plannedMeals)}
        insight={mealRatio}
        accent="meals"
        sparkline={<Sparkline values={signals.mealsByDay?.map((planned) => (planned ? 1 : 0)) || []} />}
        className="bg-surface/70"
      />
    </section>
  )
}

function QueueRow({ index, task, active, onComplete }) {
  const done = Boolean(task?.is_completed)

  return (
    <div className={`relative flex items-center gap-2.5 rounded-[5px] px-2 py-2 ${active ? 'bg-surface-sunken' : 'hover:bg-surface-muted/80'}`}>
      {active ? <span className="absolute bottom-2 left-[-4px] top-2 w-0.5 rounded-full bg-primary" aria-hidden="true" /> : null}
      <span className="w-5 text-center yd-meta">{String(index + 1).padStart(2, '0')}</span>
      <YDCheck checked={done} onClick={() => task?.id && onComplete(task.id)} label={`Complete "${taskTitle(task)}"`} />
      <div className="min-w-0 flex-1">
        <div className={`truncate text-sm ${done ? 'text-muted-foreground line-through decoration-muted-foreground' : 'text-foreground'}`}>
          {taskTitle(task)}
        </div>
        <div className="yd-meta">{taskMeta(task)}</div>
      </div>
    </div>
  )
}

function MiniModule({ icon, title, stat, detail, tone = 'neutral' }) {
  const ModuleIcon = icon

  return (
    <div className="flex items-center gap-2 rounded-[5px] border border-border/60 bg-surface px-2.5 py-2">
      <ModuleIcon className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
      <span className="text-xs font-medium text-foreground">{title}</span>
      <span className="ml-auto yd-meta text-foreground">{stat}</span>
      <span className={tone === 'amber' ? 'yd-meta text-[hsl(var(--m-finance))]' : 'yd-meta'}>{detail}</span>
    </div>
  )
}

function FocusPanel({ task, onComplete }) {
  if (!task) {
    return (
      <section className="flex min-h-0 flex-col border-r border-border/70 bg-surface p-6">
        <div className="yd-eyebrow">in focus</div>
        <h2 className="mt-3 font-display text-3xl font-normal leading-tight text-foreground">No task is in focus.</h2>
        <p className="mt-2 max-w-xl text-sm leading-6 text-muted-foreground">Add a task or pull an open loop into the day when something needs attention.</p>
      </section>
    )
  }

  const done = Boolean(task.is_completed)
  const subtaskCount = Number(task.subtask_count || 0)
  const completedSubtasks = Number(task.completed_subtask_count || 0)
  const subtaskPct = subtaskCount ? Math.min(100, Math.round((completedSubtasks / subtaskCount) * 100)) : 0

  return (
    <section className="flex min-h-0 flex-col overflow-hidden border-r border-border/70 bg-surface px-6 py-5">
      <div className="flex items-center gap-2">
        <span className="yd-eyebrow">in focus · now</span>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          className="ml-auto h-7"
          onClick={() => onComplete(task.id)}
          aria-label={done ? `Reopen ${taskTitle(task)}` : `Complete ${taskTitle(task)}`}
        >
          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
          {done ? 'Reopen' : 'Complete'}
        </Button>
        <span className="inline-flex items-center gap-1.5 yd-meta text-primary">
          <span className="h-1.5 w-1.5 rounded-full bg-primary" aria-hidden="true" />
          {done ? 'done' : 'open'}
        </span>
      </div>

      <h2 className="mt-2 font-display text-3xl font-normal leading-tight tracking-normal text-foreground">
        {taskTitle(task)}
      </h2>
      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <span className="font-data">{task.due_date ? formatRelativeDate(task.due_date) : 'anytime'}</span>
        <span>·</span>
        <span>{task.type === 'focus' ? 'Focus block' : 'Tasks'}</span>
        {task.recurrence_rule ? <YDPill tone="sage">recurring</YDPill> : null}
      </div>

      <div className="mt-6">
        <YDSectionTitle eyebrow="subtasks" title={`${completedSubtasks} of ${subtaskCount}`} />
        {subtaskCount ? (
          <div className="rounded-md border border-border/70 bg-surface-muted p-3">
            <div className="h-1.5 rounded-full bg-surface-sunken">
              <div className="h-full rounded-full bg-primary" style={{ width: `${subtaskPct}%` }} />
            </div>
            <p className="mt-2 text-xs text-muted-foreground">{subtaskPct}% complete</p>
          </div>
        ) : (
          <p className="rounded-md border border-border/70 bg-surface-muted px-3 py-3 text-xs text-muted-foreground">
            Add subtasks to break this down.
          </p>
        )}
      </div>
    </section>
  )
}

function MarginPanel({ inbox, recentNotes, dailyNote, recentActivity, onNavigateInbox, onNavigateNotes, onCapture }) {
  const noteItems = dailyNote ? [dailyNote, ...recentNotes.filter((note) => note.id !== dailyNote.id)] : recentNotes

  return (
    <aside className="yd-lined-margin flex min-h-0 flex-col border-l border-dashed border-border/80 px-4 py-5">
      <YDSectionTitle eyebrow="margin · today" title="Notes" />
      <div className="font-display text-sm italic leading-7 text-foreground">
        Keep the desk quiet. Pull one loop into the day, review the captures, then leave a trace.
      </div>
      <div className="my-3 h-px bg-[linear-gradient(to_right,hsl(var(--border))_50%,transparent_0)] bg-[length:6px_1px]" />

      <section aria-label="Inbox" className="mt-1">
        <YDSectionTitle
          eyebrow={`inbox · ${inbox.pending.length} drafts`}
          title="Pending"
          action={(
            <button type="button" onClick={onNavigateInbox} aria-label="Open inbox">
              Open <ArrowRight className="h-3 w-3" aria-hidden="true" />
            </button>
          )}
        />
        <div className="space-y-1.5">
          {inbox.pending.slice(0, 3).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={onNavigateInbox}
              className={`flex w-full items-center gap-2 rounded-[5px] border border-border/60 bg-surface px-2.5 py-2 text-left text-xs transition hover:bg-surface-overlay ${ROW_FOCUS_CLASS}`}
            >
              <Sparkles className="h-3 w-3 shrink-0 text-primary" aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate text-foreground">{item.raw_text || item.text || item.content || 'Pending capture'}</span>
              <span className="yd-meta text-primary">review →</span>
            </button>
          ))}
          {!inbox.pending.length ? <p className="rounded-[5px] bg-surface px-2.5 py-3 text-xs text-muted-foreground">Inbox is clear. New captures land here.</p> : null}
        </div>
      </section>

      <section className="mt-5">
        <YDSectionTitle
          eyebrow="notes"
          title="Recent context"
          action={(
            <button type="button" onClick={onNavigateNotes} aria-label="Open notes">
              Open <ArrowRight className="h-3 w-3" aria-hidden="true" />
            </button>
          )}
        />
        <div className="space-y-1.5">
          {noteItems.slice(0, 3).map((note) => (
            <button key={note.id} type="button" onClick={onNavigateNotes} className={`flex w-full items-center gap-2 rounded-[5px] bg-surface-muted px-2.5 py-2 text-left text-xs hover:bg-surface ${ROW_FOCUS_CLASS}`}>
              <NotebookPen className="h-3 w-3 shrink-0 text-muted-foreground" aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate text-foreground">{note.title || 'Untitled note'}</span>
              <span className="yd-meta">{note.kind === 'journal' ? 'journal' : 'note'}</span>
            </button>
          ))}
          {!noteItems.length ? <p className="rounded-[5px] bg-surface-muted px-2.5 py-3 text-xs text-muted-foreground">Capture a note to keep it within reach.</p> : null}
        </div>
      </section>

      <section className="mt-5">
        <YDSectionTitle eyebrow="activity" title="Recent activity" />
        <div className="space-y-1.5">
          {recentActivity.slice(0, 3).map((item) => (
            <div key={item.id} className="flex items-center gap-2 rounded-[5px] px-2 py-1.5 text-xs text-muted-foreground">
              <CheckCircle2 className="h-3 w-3 shrink-0 text-primary" aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate">{item.title}</span>
              <span className="yd-meta">{item.module}</span>
            </div>
          ))}
          {!recentActivity.length ? <p className="px-2 py-2 text-xs text-muted-foreground">Complete a task to build the activity trail.</p> : null}
        </div>
      </section>

      <div className="mt-auto pt-4">
        <button type="button" onClick={() => onCapture('', 'note')} className={`flex w-full items-center gap-2 rounded-[5px] border border-dashed border-border/80 bg-surface px-3 py-2 text-left text-xs text-muted-foreground hover:text-foreground ${ROW_FOCUS_CLASS}`}>
          <NotebookPen className="h-3.5 w-3.5" aria-hidden="true" />
          <span className="min-w-0 flex-1">Jot a margin note…</span>
          <YDKbd>M</YDKbd>
        </button>
      </div>
    </aside>
  )
}

function TodayDeskMode({ tasks, nowTask, inbox, recentNotes, dailyNote, recentActivity, signals, insights, onComplete, onNavigateInbox, onNavigateNotes, onCapture }) {
  return (
    <div className="grid min-h-[620px] flex-1 grid-cols-1 border-t border-border/70 lg:grid-cols-[300px_minmax(0,1fr)_280px]">
      <section className="flex min-h-0 flex-col border-r border-border/70 bg-surface px-4 py-5">
        <YDSectionTitle
          eyebrow={`queue · ${tasks.length} open`}
          title="Today"
          action={(
            <button type="button" onClick={() => onCapture('', 'task')} aria-label="Add task">
              Add <Plus className="h-3 w-3" aria-hidden="true" />
            </button>
          )}
        />
        <div className="space-y-0.5">
          {tasks.slice(0, 6).map((task, index) => (
            <QueueRow key={task.id} index={index} task={task} active={task.id === nowTask?.id || index === 0} onComplete={onComplete} />
          ))}
          {!tasks.length ? <p className="rounded-md bg-surface-muted px-3 py-6 text-sm text-muted-foreground">No tasks queued. Add one when the next action is clear.</p> : null}
        </div>
        <div className="mt-auto space-y-1.5 pt-4">
          <MiniModule icon={Dumbbell} title="Fitness" stat={`${formatNumber(signals.workoutCount)} / wk`} detail={insights.fitness?.paceLabel || 'quiet'} />
          <MiniModule icon={Utensils} title="Meals" stat={formatNumber(signals.plannedMeals)} detail={insights.meals?.ratioLabel || 'planned'} />
          <MiniModule icon={Wallet} title="Finance" stat="week" detail={formatCompactCurrency(signals.spendThisWeek)} tone="amber" />
        </div>
      </section>

      <FocusPanel task={nowTask || tasks[0]} onComplete={onComplete} />

      <MarginPanel
        inbox={inbox}
        recentNotes={recentNotes}
        dailyNote={dailyNote}
        recentActivity={recentActivity}
        onNavigateInbox={onNavigateInbox}
        onNavigateNotes={onNavigateNotes}
        onCapture={onCapture}
      />
    </div>
  )
}

function TodayLedgerMode({ tasks, inbox, currentDate, onComplete, onNavigateInbox }) {
  const rows = tasks.slice(0, 7)
  const nowPct = progressBetweenHours(currentDate, 8, 17)

  return (
    <div className="grid min-h-[620px] flex-1 grid-cols-1 border-t border-border/70 lg:grid-cols-[minmax(0,1fr)_320px]">
      <section className="relative border-r border-border/70 bg-surface px-6 py-5">
        <YDSectionTitle eyebrow="today · ledger" title="Day" />
        <div className="relative mt-2 h-[540px] pl-14">
          {Array.from({ length: 9 }).map((_, index) => (
            <div key={index} className="absolute left-0 right-0 border-t border-dashed border-border/70" style={{ top: `${index * 12}%` }}>
              <span className="absolute -top-2 left-0 w-11 text-right yd-meta">{String(index + 8).padStart(2, '0')}:00</span>
            </div>
          ))}
          <div className="absolute left-10 right-0" style={{ top: `${nowPct}%` }}>
            <div className="yd-tide" />
            <span className="absolute -left-12 -top-2 yd-meta text-primary">now ›</span>
          </div>
          {rows.map((task, index) => (
            <div key={task.id} className="absolute left-14 right-3" style={{ top: `${8 + index * 12}%`, height: '9%' }}>
              <div className={`flex h-full gap-2 rounded-md border px-2.5 py-1.5 shadow-sm ${index === 0 ? 'border-primary bg-surface-overlay shadow-[0_6px_16px_hsl(var(--sun)/0.1)]' : 'border-border/70 bg-surface'}`}>
                <div className={`w-0.5 rounded-full ${index === 0 ? 'bg-primary' : 'bg-muted-foreground'}`} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 text-xs font-medium">
                    <YDCheck checked={Boolean(task.is_completed)} onClick={() => onComplete(task.id)} label={`Complete "${taskTitle(task)}"`} />
                    <span className="truncate">{taskTitle(task)}</span>
                    {index === 0 ? <YDPill tone="sage" className="ml-auto">now</YDPill> : null}
                  </div>
                  <div className="mt-1 truncate yd-meta">{taskMeta(task)}</div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>
      <section className="bg-surface px-5 py-5">
        <YDSectionTitle eyebrow="from inbox" title="Captured today" action={<button type="button" onClick={onNavigateInbox} aria-label="Open captured drafts">{inbox.pending.length} drafts</button>} />
        <div className="space-y-1.5">
          {inbox.pending.slice(0, 5).map((item) => (
            <button key={item.id} type="button" onClick={onNavigateInbox} className={`flex w-full items-start gap-2 rounded-[5px] bg-surface-muted px-2.5 py-2 text-left text-xs hover:bg-surface-sunken ${ROW_FOCUS_CLASS}`}>
              <InboxIcon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
              <span className="min-w-0 flex-1">
                <span className="line-clamp-2 text-foreground">{item.raw_text || 'Pending capture'}</span>
                <span className="mt-0.5 block yd-meta">{item.provider || 'inbox'} · waiting review</span>
              </span>
            </button>
          ))}
        </div>
      </section>
    </div>
  )
}

function TodayLoopsMode({ tasks, inbox, recentNotes, currentDate, onNavigateInbox, onCapture }) {
  const loops = [
    ...tasks.map((task) => ({ id: `task-${task.id}`, title: taskTitle(task), ctx: task.type || 'task', age: ageInDays(task.created_at), pri: task.due_date ? 'med' : 'high' })),
    ...inbox.pending.map((item) => ({ id: `inbox-${item.id}`, title: item.raw_text || 'Pending capture', ctx: item.provider || 'inbox', age: ageInDays(item.created_at), pri: 'med' })),
    ...recentNotes.map((note) => ({ id: `note-${note.id}`, title: note.title || 'Untitled note', ctx: note.kind || 'note', age: ageInDays(note.created_at), pri: 'low' })),
  ].slice(0, 8)

  return (
    <div className="grid min-h-[620px] flex-1 grid-cols-1 border-t border-border/70 lg:grid-cols-[minmax(0,1fr)_300px]">
      <section className="border-r border-border/70 bg-surface px-6 py-5">
        <div className="mb-5 flex items-end gap-4">
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-4xl font-normal leading-tight text-foreground">{loops.length} loops, {tasks.length} anchors.</h2>
            <p className="mt-1 text-sm text-muted-foreground">Thread length shows age. Pull one into the day.</p>
          </div>
          <YDStat label="aging" value={loops.filter((loop) => loop.age >= 7).length} sub="≥7d" tone="warm" />
        </div>
        <div className="mb-6">
          <YDSectionTitle eyebrow="anchors · timed today" title="Thin timeline" />
          <div className="relative h-14 px-9">
            <div className="absolute left-9 right-9 top-8 h-px bg-border/80" />
            <div className="absolute top-2 bottom-0 w-px bg-primary" style={{ left: `${dayProgress(currentDate)}%` }} />
            <span className="absolute top-0 -translate-x-1/2 bg-surface px-1 yd-meta text-primary" style={{ left: `${dayProgress(currentDate)}%` }}>now</span>
            {tasks.slice(0, 4).map((task, index) => (
              <span
                key={task.id}
                className={`absolute top-7 -translate-x-1/2 rounded border px-2 py-0.5 yd-meta ${index === 0 ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-surface-muted text-foreground'}`}
                style={{ left: `${28 + index * 18}%` }}
              >
                {taskTitle(task).slice(0, 22)}
              </span>
            ))}
          </div>
        </div>
        <YDSectionTitle eyebrow="open loops · length = age" title="Threads" />
        <div className="space-y-4">
          {loops.map((loop) => <LoopThread key={loop.id} loop={loop} />)}
          {!loops.length ? <p className="rounded-md bg-surface-muted px-3 py-8 text-sm text-muted-foreground">No open loops. Capture follow-ups or undated tasks to start tracking them.</p> : null}
        </div>
      </section>
      <section className="bg-surface px-5 py-5">
        <YDSectionTitle eyebrow="quick" title="Capture" />
        <button type="button" onClick={() => onCapture('', 'note')} className={`min-h-24 w-full rounded-md border border-dashed border-border bg-surface-muted px-3 py-3 text-left text-xs text-muted-foreground hover:bg-surface-sunken ${ROW_FOCUS_CLASS}`}>
          Capture a task, focus item, reminder, note, or journal entry. It saves directly to the workspace.
          <div className="mt-3 flex flex-wrap gap-1.5">
            {['task', 'reminder', 'focus', 'note', 'journal'].map((item) => <YDPill key={item}>{item}</YDPill>)}
          </div>
        </button>
        <div className="mt-5">
          <YDSectionTitle eyebrow={`inbox · ${inbox.pending.length} drafts`} title="Pending" />
          <div className="space-y-1.5">
            {inbox.pending.slice(0, 4).map((item) => (
              <button key={item.id} type="button" onClick={onNavigateInbox} className={`flex w-full items-center gap-2 rounded-[5px] bg-surface-muted px-2.5 py-2 text-left text-xs hover:bg-surface-sunken ${ROW_FOCUS_CLASS}`}>
                <Sparkles className="h-3 w-3 text-primary" aria-hidden="true" />
                <span className="min-w-0 flex-1 truncate">{item.raw_text || 'Pending capture'}</span>
                <span className="yd-meta text-primary">→ draft</span>
              </button>
            ))}
          </div>
        </div>
      </section>
    </div>
  )
}

function LoopThread({ loop }) {
  const aging = loop.age >= 7
  const width = Math.min(42 + loop.age * 10, 280)
  const priorityColor = loop.pri === 'high' ? 'bg-[hsl(var(--m-inbox))]' : loop.pri === 'med' ? 'bg-primary' : 'bg-muted-foreground'

  return (
    <div className="flex items-center gap-3 rounded-[5px] px-2 py-2 hover:bg-surface-muted/80">
      <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${priorityColor}`} />
      <div className="w-56 min-w-0">
        <div className="truncate text-sm text-foreground">{loop.title}</div>
        <div className="yd-meta">{loop.ctx} · touched {loop.age || 0}d ago</div>
      </div>
      <div className="relative h-6 min-w-28 flex-1">
        <div
          className={`absolute top-3 h-0.5 rounded-full ${aging ? 'bg-[linear-gradient(90deg,hsl(var(--m-inbox)/0.2),hsl(var(--m-inbox)))]' : 'bg-[linear-gradient(90deg,hsl(var(--sun)/0.2),hsl(var(--sun)))]'}`}
          style={{ width }}
        />
        <span className={`absolute top-0 -translate-x-1/2 yd-meta ${aging ? 'text-[hsl(var(--m-inbox))]' : ''}`} style={{ left: width / 2 }}>{loop.age || 0}d</span>
        <span className={`absolute top-2 h-2.5 w-2.5 rounded-full border bg-surface ${aging ? 'border-[hsl(var(--m-inbox))]' : 'border-primary'}`} style={{ left: width - 4 }} />
      </div>
      <YDPill tone="ghost">{loop.pri}</YDPill>
    </div>
  )
}

export default function Home() {
  const navigate = useNavigate()
  const { toast } = useToast()
  const { summary, isLoading, error, refresh } = useDashboardData()
  const prioritySections = summary.prioritySections
  const recentNotes = summary.recentNotes
  const dailyNote = summary.dailyNote
  const inbox = summary.inbox
  const signals = summary.signals
  const insights = summary.insights
  const moduleArtifacts = summary.moduleArtifacts

  const [currentDate, setCurrentDate] = useState(() => new Date())
  const [captureOpen, setCaptureOpen] = useState(false)
  const [captureSeed, setCaptureSeed] = useState('')
  const [captureSeedType, setCaptureSeedType] = useState('note')
  const [isSavingCapture, setIsSavingCapture] = useState(false)
  const [todayMode, setTodayMode] = useState('desk')

  useEffect(() => {
    const timer = window.setInterval(() => setCurrentDate(new Date()), 60_000)
    return () => window.clearInterval(timer)
  }, [])

  const handleCompleteTask = async (taskId) => {
    try {
      await apiRequest(`/api/tasks/${taskId}/toggle`, { method: 'PUT' }, 'Failed to update task')
      toast.success('Task completed')
      await refresh()
    } catch (taskError) {
      toast.error('Task update failed', taskError.message)
    }
  }

  const handleSaveCapture = async ({ captureType, title, content, dueDate }) => {
    try {
      setIsSavingCapture(true)

      if (captureType === 'note' || captureType === 'journal') {
        await apiJsonRequest('/api/notes', {
          method: 'POST',
          body: {
            title: buildNoteTitle(captureType, title, content),
            content: sanitizeRichHtml(content),
            kind: captureType,
          },
        }, 'Failed to save note')
      } else {
        const taskType = captureType === 'reminder' ? 'reminder' : captureType === 'focus' ? 'focus' : 'general'
        await apiJsonRequest('/api/tasks', {
          method: 'POST',
          body: {
            content: content.trim(),
            type: taskType,
            due_date: dueDate || null,
          },
        }, 'Failed to save task')
      }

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

  const handleOpenCapture = (text, type) => {
    setCaptureSeed(text || '')
    setCaptureSeedType(type || 'note')
    setCaptureOpen(true)
  }

  const todayTasks = prioritySections.now
  const weatherLine = moduleArtifacts.today?.weatherLabel && moduleArtifacts.today.weatherLabel !== 'Unavailable'
    ? moduleArtifacts.today.weatherLabel
    : summary.context.weather.temp && summary.context.weather.temp !== '—'
      ? `${summary.context.weather.temp} · ${summary.context.weather.condition}`
      : 'Weather unavailable'
  const statusLine = [
    todayTasks.length ? `${todayTasks.length} task${todayTasks.length === 1 ? '' : 's'} on the desk.` : 'The desk is clear.',
    inbox.pending.length ? `${inbox.pending.length} capture${inbox.pending.length === 1 ? '' : 's'} need review.` : 'Inbox is quiet.',
    weatherLine === 'Weather unavailable' ? 'Weather unavailable.' : `Weather: ${weatherLine}.`,
  ].join(' ')
  const nowTask = todayTasks[0] || null
  const dateKicker = formatDateKicker(currentDate)
  const dayOfYear = useMemo(() => {
    const start = new Date(currentDate.getFullYear(), 0, 0)
    return Math.floor((currentDate - start) / 86_400_000)
  }, [currentDate])
  const recentActivity = Array.isArray(summary.recentActivity) ? summary.recentActivity : []

  if (isLoading) return <LoadingShell />

  return (
    <div className="flex min-h-screen flex-col bg-surface text-foreground">
      <header className="border-b border-border/70 bg-surface" role="banner">
        <div className="flex flex-wrap items-center gap-3 px-4 py-3 md:px-6">
          <div className="flex items-baseline gap-3">
            <span className="yd-eyebrow">{dateKicker}</span>
            <span className="yd-meta">day {dayOfYear} of 365</span>
          </div>
          <YDPill tone="sage">Today</YDPill>
          <span className="ml-auto" />
          <YDTimeChip time={formatDateTime(currentDate).split(',').pop()?.trim()?.slice(0, 5) || 'local'} temp={summary.context.weather.temp || '—'} cond={summary.context.weather.condition || 'weather'} />
          <ModeTabs value={todayMode} onChange={setTodayMode} />
        </div>

        <div className="flex flex-col gap-4 px-4 pb-4 md:flex-row md:items-end md:px-6">
          <div className="min-w-0 flex-1">
            <h1 className="yd-display-xl font-normal leading-none">
              {greetingFor(currentDate)}
            </h1>
            <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
              {statusLine}
            </p>
          </div>
          <div className="flex items-center gap-4">
            <YDStat label="done today" value={formatNumber(todayTasks.filter((task) => task.is_completed).length)} sub={`/ ${formatNumber(todayTasks.length)}`} />
            <YDStat label="open loops" value={formatNumber(todayTasks.filter((task) => !task.due_date).length)} sub="undated" />
            <YDStat label="inbox" value={formatNumber(inbox.pending.length)} sub="drafts" tone={inbox.pending.length ? 'warm' : 'neutral'} />
          </div>
        </div>
      </header>

      {error ? (
        <div className="mx-4 mt-3 rounded-md border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive md:mx-6" role="alert">
          <div className="mb-1 flex items-center gap-2 font-medium">
            <AlertTriangle className="h-4 w-4" aria-hidden="true" /> Dashboard data issue
          </div>
          Dashboard data is incomplete. Showing available structure.
        </div>
      ) : null}

      <MetricStrip signals={signals} insights={insights} />

      <div
        role="tabpanel"
        id={`today-${todayMode}-panel`}
        aria-labelledby={`today-${todayMode}-tab`}
        className="flex min-h-0 flex-1 flex-col focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {todayMode === 'ledger' ? (
          <TodayLedgerMode tasks={todayTasks} inbox={inbox} currentDate={currentDate} onComplete={handleCompleteTask} onNavigateInbox={() => navigate('/inbox')} />
        ) : todayMode === 'loops' ? (
          <TodayLoopsMode tasks={todayTasks} inbox={inbox} recentNotes={recentNotes} currentDate={currentDate} onNavigateInbox={() => navigate('/inbox')} onCapture={handleOpenCapture} />
        ) : (
          <TodayDeskMode
            tasks={todayTasks}
            nowTask={nowTask}
            inbox={inbox}
            recentNotes={recentNotes}
            dailyNote={dailyNote}
            recentActivity={recentActivity}
            signals={signals}
            insights={insights}
            onComplete={handleCompleteTask}
            onNavigateInbox={() => navigate('/inbox')}
            onNavigateNotes={() => navigate('/notes')}
            onCapture={handleOpenCapture}
          />
        )}
      </div>

      <div className="border-t border-border/70 bg-surface px-4 py-3 md:px-6">
        <YDAskBar placeholder="Capture anything…" actionLabel="Capture" onClick={() => handleOpenCapture('', 'note')} />
      </div>

      <Button
        type="button"
        size="sm"
        className="fixed bottom-5 right-5 z-20 h-10 rounded-md border border-primary/30 shadow-none"
        onClick={() => handleOpenCapture('', 'note')}
        aria-label="Open quick capture"
      >
        <Plus className="h-4 w-4" aria-hidden="true" />
        <span className="sr-only">Open quick capture</span>
      </Button>

      <UniversalCaptureDialog
        open={captureOpen}
        onOpenChange={setCaptureOpen}
        initialContent={captureSeed}
        initialType={captureSeedType}
        onSave={handleSaveCapture}
        isSaving={isSavingCapture}
      />
    </div>
  )
}
