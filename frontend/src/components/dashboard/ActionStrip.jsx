import { CheckCircle2, CircleDashed } from 'lucide-react'
import { motion, AnimatePresence } from 'framer-motion'
import { formatRelativeDate } from '@/lib/formatters'

const MotionDiv = motion.div

function ActionItem({ task, onComplete }) {
  return (
    <MotionDiv
      layout
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, x: -20, transition: { duration: 0.15 } }}
      className="group flex w-full items-center gap-3 border-b border-border/40 dark:border-border/20 py-3 transition-colors hover:bg-muted/30 dark:hover:bg-muted/5 px-2"
    >
      <button
        type="button"
        onClick={() => onComplete(task.id)}
        className="relative flex items-center justify-center rounded-full text-primary/50 dark:text-primary/40 transition-all hover:text-primary hover:scale-110 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary"
        aria-label={`Complete "${task.content}"`}
      >
        <CircleDashed className="h-5 w-5 group-hover:opacity-0 transition-opacity absolute" aria-hidden="true" />
        <CheckCircle2 className="h-5 w-5 opacity-0 group-hover:opacity-100 transition-opacity" aria-hidden="true" />
      </button>
      <div className="min-w-0 flex-1 flex flex-col justify-center">
        <p className="truncate text-base font-bold text-foreground tracking-tight group-hover:text-primary transition-colors">{task.content}</p>
      </div>
      <div className="flex shrink-0 items-center gap-3">
        <span className="text-[9px] uppercase tracking-widest font-bold text-foreground/70 bg-muted/60 dark:bg-muted/30 px-2 py-0.5 border border-border/50 rounded-sm">
          {task.type === 'focus' ? 'Focus' : task.type === 'reminder' ? 'Reminder' : 'Task'}
        </span>
        {task.due_date && (
          <span className="font-data text-[10px] text-muted-foreground font-medium text-right min-w-[60px]">
            {formatRelativeDate(task.due_date)}
          </span>
        )}
      </div>
    </MotionDiv>
  )
}

export function ActionStrip({ tasks, onComplete }) {
  if (!tasks.length) {
    return (
      <div className="py-6 text-sm font-data font-medium text-muted-foreground flex items-center gap-2">
        <span className="h-1.5 w-1.5 bg-muted-foreground/50 rounded-full inline-block"></span>
        NO ACTIVE OPERATIONS. RUNWAY CLEAR.
      </div>
    )
  }

  return (
    <div className="flex flex-col w-full">
      <AnimatePresence mode="popLayout">
        {tasks.map((task) => (
          <ActionItem
            key={task.id}
            task={task}
            onComplete={onComplete}
          />
        ))}
      </AnimatePresence>
    </div>
  )
}
