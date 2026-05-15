import { useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { CheckCircle2, ChevronDown } from 'lucide-react'
import { formatRelativeDate } from '@/lib/formatters'

const MotionDiv = motion.div

function BacklogItem({ task, onComplete }) {
  return (
    <div className="flex items-start gap-3 py-3 border-b border-border/10 last:border-0 hover:bg-muted/5 transition-colors px-2">
      <button
        type="button"
        onClick={() => onComplete(task.id)}
        className="mt-0.5 flex shrink-0 h-4 w-4 items-center justify-center border border-primary/30 bg-primary/5 text-primary/40 transition-colors hover:border-primary hover:bg-primary/20 hover:text-primary focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary"
        aria-label={`Complete "${task.content}"`}
      >
        <CheckCircle2 className="h-3 w-3 opacity-0 hover:opacity-100 transition-opacity" aria-hidden="true" />
      </button>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium tracking-tight text-foreground/90">{task.content}</p>
        <p className="font-data mt-0.5 text-[9px] uppercase tracking-widest text-muted-foreground/70">
          {task.type === 'focus' ? 'Focus' : task.type === 'reminder' ? 'Reminder' : 'Task'}
          {task.due_date ? ` // ${formatRelativeDate(task.due_date)}` : ''}
        </p>
      </div>
    </div>
  )
}

function BacklogSection({ title, items, emptyLabel, onComplete }) {
  return (
    <div className="border border-border/20 bg-background/50 p-4 relative overflow-hidden group">
      <div className="absolute top-0 left-0 w-1.5 h-1.5 border-t border-l border-primary/30"></div>
      <div className="flex items-center gap-2 pb-3 border-b border-border/10 mb-2">
        <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-muted-foreground group-hover:text-primary/80 transition-colors">
          {title}
        </p>
        <span className="font-data bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground border border-border/30">{items.length}</span>
      </div>
      {items.length > 0 ? (
        <div className="flex flex-col">
          {items.map((task) => (
            <BacklogItem key={task.id} task={task} onComplete={onComplete} />
          ))}
        </div>
      ) : (
        <p className="py-4 text-xs font-data tracking-widest uppercase text-muted-foreground/50">{emptyLabel}</p>
      )}
    </div>
  )
}

export function FocusList({ prioritySections, onCompleteTask }) {
  const [showBacklog, setShowBacklog] = useState(false)
  const prefersReducedMotion = useReducedMotion()
  const backlogCount = prioritySections.later.length + prioritySections.done.length

  if (backlogCount === 0) return null

  return (
    <section aria-label="Task backlog" className="sticky top-8 border-t border-border/20 pt-4 lg:border-none lg:pt-0">
      <button
        type="button"
        onClick={() => setShowBacklog((v) => !v)}
        className="flex w-full items-center justify-between text-left group pb-4 border-b border-border/20 hover:border-primary/40 transition-colors"
      >
        <div className="flex items-center gap-3">
          <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-muted-foreground group-hover:text-primary transition-colors">
            Backlog Archive
          </p>
          <span className="bg-muted px-1.5 py-0.5 font-data text-[10px] text-muted-foreground border border-border/30 group-hover:border-primary/30 group-hover:text-primary transition-colors">{backlogCount}</span>
        </div>
        <ChevronDown
          className={`h-4 w-4 text-muted-foreground transition-transform group-hover:text-primary ${showBacklog ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
      </button>

      <AnimatePresence>
        {showBacklog ? (
          <MotionDiv
            initial={prefersReducedMotion ? false : { height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.3, ease: [0.25, 0.46, 0.45, 0.94] }}
            className="overflow-hidden"
          >
            <div className="grid gap-6 pt-6">
              <BacklogSection
                title="Later Tasks"
                items={prioritySections.later}
                emptyLabel="Zero deferred tasks."
                onComplete={onCompleteTask}
              />
              <BacklogSection
                title="Completed Operations"
                items={prioritySections.done}
                emptyLabel="Zero completed tasks logged."
                onComplete={onCompleteTask}
              />
            </div>
          </MotionDiv>
        ) : null}
      </AnimatePresence>
    </section>
  )
}
