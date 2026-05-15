import { motion, useReducedMotion } from 'framer-motion'
import { ArrowRight, Database } from 'lucide-react'
import { formatDateTime } from '@/lib/formatters'
import { stripRichText } from '@/lib/sanitize'

const fadeLeft = {
  initial: { opacity: 0, x: -20 },
  animate: { opacity: 1, x: 0, transition: { duration: 0.4, ease: [0.25, 0.46, 0.45, 0.94] } },
}

function TimelineEntry({ note, isLatest }) {
  const preview = stripRichText(note.content || '').trim()

  return (
    <motion.div variants={fadeLeft} className="group relative flex gap-6 pb-8 last:pb-0">
      {/* Timeline vector element */}
      <div className="relative flex flex-col items-center">
        <div
          className={`z-10 flex h-5 w-5 shrink-0 items-center justify-center border transition-all ${
            isLatest
              ? 'border-primary bg-primary/15 text-primary shadow-[0_0_10px_hsl(var(--accent-cyan)/0.2)]'
              : 'border-border/60 dark:border-border/40 bg-background text-muted-foreground group-hover:border-primary/40 group-hover:text-primary/80'
          }`}
        >
          <Database className="h-2.5 w-2.5" />
        </div>
        <div className="absolute top-5 bottom-0 w-px bg-gradient-to-b from-primary/40 via-border/30 to-transparent group-hover:from-primary/60 transition-colors" />
      </div>

      {/* Content block */}
      <div className={`min-w-0 flex-1 border border-border/30 p-4 transition-all duration-300 ${isLatest ? 'bg-primary/[0.03] border-primary/30 shadow-sm' : 'bg-card/50 hover:bg-muted/30 dark:hover:bg-muted/5'}`}>
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
          <div className="flex items-center gap-3">
            <h3 className={`font-display text-lg font-extrabold tracking-tight ${isLatest ? 'text-foreground' : 'text-foreground/90'}`}>
              {note.title}
            </h3>
            {isLatest && (
              <span className="shrink-0 border border-primary/40 bg-primary/15 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-widest text-primary animate-pulse">
                Live Data
              </span>
            )}
          </div>
          <p className="font-data text-[10px] text-muted-foreground font-bold uppercase tracking-widest">
            {formatDateTime(note.updated_at || note.created_at)}
          </p>
        </div>
        
        <div className="flex items-center gap-2 mb-3">
          <span className="shrink-0 bg-muted/60 dark:bg-muted/40 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-widest text-foreground/70 border border-border/40">
            {note.kind === 'journal' ? 'Journal' : 'Note'}
          </span>
        </div>

        {preview && (
          <p className="line-clamp-3 text-sm leading-relaxed text-muted-foreground font-serif font-medium">
            {preview}
          </p>
        )}
      </div>
    </motion.div>
  )
}

export function NotesTimeline({ notes, dailyNote, onNavigateNotes }) {
  const prefersReducedMotion = useReducedMotion()
  const MotionDiv = motion.div

  const latestId = dailyNote?.id || notes[0]?.id

  return (
    <section aria-label="Recent notes and journal entries" className="relative">
      <div className="flex items-center justify-between border-b border-border/40 dark:border-border/20 pb-2 mb-6">
        <h2 className="text-[10px] font-bold uppercase tracking-[0.2em] text-primary/90 flex items-center gap-2">
          <span className="h-1.5 w-1.5 bg-primary block"></span>
          Memory Bank
        </h2>
        <button
          type="button"
          onClick={onNavigateNotes}
          className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-widest text-primary transition-colors hover:text-primary/80"
        >
          Access Records
          <ArrowRight className="h-3 w-3" aria-hidden="true" />
        </button>
      </div>

      {notes.length > 0 ? (
        <MotionDiv
          initial={prefersReducedMotion ? false : 'initial'}
          animate="animate"
          variants={{ animate: { transition: { staggerChildren: 0.1 } } }}
        >
          {notes.map((note) => (
            <TimelineEntry
              key={note.id}
              note={note}
              isLatest={note.id === latestId}
            />
          ))}
        </MotionDiv>
      ) : (
        <div className="flex items-center justify-center border border-dashed border-border/40 py-8 bg-muted/10">
          <p className="text-sm font-data font-medium tracking-widest text-muted-foreground uppercase">
            Memory Bank empty. Awaiting input.
          </p>
        </div>
      )}
    </section>
  )
}
