import { motion, AnimatePresence } from 'framer-motion'
import { Check, TerminalSquare, RefreshCw, AlertTriangle, CheckSquare } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { formatDateTime } from '@/lib/formatters'

const MotionDiv = motion.div

function TriageItem({ ingestion, onConfirm, onReview, busyId }) {
  const isBusy = busyId === ingestion.id

  return (
    <MotionDiv
      layout
      initial={{ opacity: 0, x: -20, backgroundColor: "hsl(var(--muted)/0.3)" }}
      animate={{ opacity: 1, x: 0, backgroundColor: "hsl(var(--muted)/0.1)" }}
      exit={{ opacity: 0, x: 40, height: 0, scale: 0.95, transition: { duration: 0.3 } }}
      className="group relative flex flex-col md:flex-row items-start md:items-center gap-4 border border-border/40 dark:border-border/20 p-4 mb-2 hover:border-primary/50 transition-all bg-card/50"
    >
      {/* Decorative corner */}
      <div className="absolute top-0 left-0 w-1.5 h-1.5 border-t-[2px] border-l-[2px] border-primary/60 opacity-0 group-hover:opacity-100 transition-opacity"></div>
      
      {/* Status indicator */}
      <div className="flex items-center gap-3 shrink-0">
        <div className="flex h-8 w-8 items-center justify-center border border-primary/30 bg-primary/10 text-primary">
          <AlertTriangle className="h-4 w-4" />
        </div>
        <div className="flex flex-col">
          <span className="font-data text-[10px] text-muted-foreground uppercase tracking-widest font-bold">
            {ingestion.provider}
          </span>
          <span className="font-data text-xs text-foreground/90 font-medium">
            {formatDateTime(ingestion.created_at).toUpperCase()}
          </span>
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 min-w-0 border-l border-border/40 pl-4 py-1">
        <p className="text-sm font-bold text-foreground font-data tracking-wide truncate">{ingestion.raw_text}</p>
      </div>

      {/* Actions */}
      <div className="flex shrink-0 items-center gap-2 mt-2 md:mt-0 w-full md:w-auto justify-end">
        <Button
          size="sm"
          variant="outline"
          className="h-8 rounded-none border-primary/30 text-primary hover:bg-primary/15 hover:text-primary transition-all text-[10px] font-extrabold tracking-widest uppercase px-3"
          onClick={() => onReview()}
        >
          <TerminalSquare className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
          Review
        </Button>
        <Button
          size="sm"
          className="h-8 rounded-none bg-primary/15 border border-primary/40 text-primary hover:bg-primary hover:text-primary-foreground transition-all text-[10px] font-extrabold tracking-widest uppercase px-3"
          onClick={() => onConfirm(ingestion.id)}
          disabled={isBusy}
        >
          {isBusy ? (
            <RefreshCw className="mr-1.5 h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <CheckSquare className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
          )}
          Confirm
        </Button>
      </div>
    </MotionDiv>
  )
}

export function TriageQueue({ inbox, onConfirm, busyId, onNavigateInbox }) {
  const pending = inbox.pending.slice(0, 4)
  const hasMore = inbox.pending.length > 4

  return (
    <section aria-label="Inbox triage" className="relative">
      <div className="flex items-center justify-between border-b border-border/40 dark:border-border/20 pb-2 mb-4">
        <div className="flex items-center gap-3">
          <h2 className="text-[10px] font-bold uppercase tracking-[0.2em] text-primary/90 flex items-center gap-2">
            <span className="h-1.5 w-1.5 bg-primary block animate-pulse"></span>
            Pending Triage
          </h2>
          {inbox.pending.length > 0 && (
            <span className="border border-primary/30 bg-primary/10 px-2 py-0.5 font-data text-[10px] font-bold text-primary">
              {inbox.pending.length} DETECTED
            </span>
          )}
        </div>
      </div>

      {pending.length > 0 ? (
        <div className="relative">
          <AnimatePresence mode="popLayout">
            {pending.map((ingestion) => (
              <TriageItem
                key={ingestion.id}
                ingestion={ingestion}
                onConfirm={onConfirm}
                onReview={onNavigateInbox}
                busyId={busyId}
              />
            ))}
          </AnimatePresence>

          {hasMore && (
            <button
              type="button"
              onClick={onNavigateInbox}
              className="mt-4 flex w-full items-center justify-center border border-dashed border-primary/40 bg-primary/5 py-2 text-[10px] font-bold uppercase tracking-widest text-primary transition-colors hover:bg-primary/15 hover:border-primary/60"
            >
              Access Complete Queue (+{inbox.pending.length - 4})
            </button>
          )}
        </div>
      ) : (
        <div className="flex items-center justify-center border border-dashed border-border/40 py-8 bg-muted/10">
          <div className="flex items-center gap-2 text-sm font-data tracking-widest font-medium text-muted-foreground uppercase">
            <Check className="h-4 w-4 text-primary/70" aria-hidden="true" />
            Zero items detected. Queue nominal.
          </div>
        </div>
      )}
    </section>
  )
}
