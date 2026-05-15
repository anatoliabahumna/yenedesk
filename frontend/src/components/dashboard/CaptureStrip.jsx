import { useRef, useState } from 'react'
import { ArrowRight, TerminalSquare, Command } from 'lucide-react'

const QUICK_TYPES = [
  { id: 'note', label: 'Note' },
  { id: 'task', label: 'Task' },
  { id: 'reminder', label: 'Reminder' },
]

export function CaptureStrip({ onOpenCapture, draft, setDraft }) {
  const inputRef = useRef(null)
  const [selectedType, setSelectedType] = useState('note')

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && draft.trim()) {
      e.preventDefault()
      onOpenCapture(draft, selectedType)
    }
  }

  return (
    <div className="relative overflow-hidden border border-primary/30 bg-muted/40 dark:bg-muted/10 shadow-sm backdrop-blur-sm transition-all focus-within:border-primary focus-within:shadow-[0_0_20px_hsl(var(--accent-cyan)/0.1)] group">
      
      {/* Scanning laser effect */}
      <div className="absolute inset-0 pointer-events-none opacity-0 group-focus-within:opacity-100 transition-opacity">
        <div className="h-[1px] w-full bg-gradient-to-r from-transparent via-primary/60 to-transparent animate-scan" />
      </div>

      {/* Decorative corners */}
      <div className="absolute top-0 left-0 w-1.5 h-1.5 border-t-2 border-l-2 border-primary/60"></div>
      <div className="absolute bottom-0 right-0 w-1.5 h-1.5 border-b-2 border-r-2 border-primary/60"></div>

      <div className="flex items-center gap-3 px-4 py-3 md:px-5 md:py-4">
        {/* Terminal prefix */}
        <div className="hidden shrink-0 items-center justify-center text-primary/80 md:flex animate-pulse">
          <TerminalSquare className="h-5 w-5" aria-hidden="true" />
        </div>
        <div className="hidden shrink-0 text-primary font-bold font-data text-sm md:block mr-2">
          &gt;_
        </div>

        {/* Input */}
        <input
          ref={inputRef}
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="ENTER DIRECTIVE OR DATA..."
          className="min-w-0 flex-1 bg-transparent text-base font-data tracking-wide text-foreground placeholder:text-muted-foreground focus:outline-none"
          aria-label="Universal capture"
        />

        {/* Type selector pills - tech styling */}
        <div className="hidden items-center gap-2 sm:flex border-l border-primary/30 pl-4 ml-2">
          {QUICK_TYPES.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSelectedType(t.id)}
              className={`px-2 py-1 text-[10px] font-bold uppercase tracking-widest transition-all border ${
                selectedType === t.id
                  ? 'border-primary/60 bg-primary/15 text-primary shadow-[0_0_8px_hsl(var(--accent-cyan)/0.1)]'
                  : 'border-transparent text-muted-foreground hover:text-foreground hover:border-border/50'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Submit */}
        <button
          type="button"
          onClick={() => draft.trim() && onOpenCapture(draft, selectedType)}
          disabled={!draft.trim()}
          className="ml-2 flex h-8 w-8 shrink-0 items-center justify-center bg-primary/15 text-primary border border-primary/40 transition-all hover:bg-primary/25 hover:shadow-[0_0_8px_hsl(var(--accent-cyan)/0.2)] disabled:opacity-40 disabled:hover:bg-primary/15 disabled:hover:shadow-none"
          aria-label="Execute capture"
        >
          <Command className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  )
}
