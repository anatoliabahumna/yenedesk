import { useEffect, useRef, useState } from 'react'
import { Sparkles, Terminal, User, Copy, Check } from 'lucide-react'
import { DeskChatActionCard } from './DeskChatActionCard'
import { Surface } from '@/components/ui/surface'
import { Badge } from '@/components/ui/badge'

const TOOL_DESCRIPTIONS = {
  query_data: 'Checking workspace totals…',
  search_notes_semantic: 'Searching notes and journals…',
  answer_query: 'Preparing an answer…',
  edit_task: 'Preparing task edits…',
  edit_finance_transaction: 'Preparing transaction edits…',
  create_note: 'Staging a note draft…',
  create_task: 'Staging a task draft…',
  log_expense: 'Staging a finance draft…',
  log_workout: 'Staging a workout draft…',
  log_meal: 'Staging a meal draft…',
}

function getToolDisplayLabel(toolName) {
  return TOOL_DESCRIPTIONS[toolName] || `Running ${String(toolName).replaceAll('_', ' ')}…`
}

function parseSimpleMarkdown(text) {
  if (!text) return ''

  // Split by double asterisks for bold highlights
  const parts = text.split(/(\*\*[^*]+\*\*)/g)
  return parts.map((part, index) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return <strong key={index} className="font-bold text-foreground">{part.slice(2, -2)}</strong>
    }
    return part
  })
}

export function DeskChatBubble({ message, isStreamingActive }) {
  const { role, content, toolCalls = [], ingestionId, draftActions = [] } = message
  const isUser = role === 'user'
  const [copied, setCopied] = useState(false)
  const copiedResetTimerRef = useRef(null)

  useEffect(() => () => window.clearTimeout(copiedResetTimerRef.current), [])

  const handleCopy = async () => {
    if (!content || !navigator.clipboard?.writeText) return
    try {
      await navigator.clipboard.writeText(content)
    } catch {
      return
    }
    setCopied(true)
    window.clearTimeout(copiedResetTimerRef.current)
    copiedResetTimerRef.current = window.setTimeout(() => {
      setCopied(false)
      copiedResetTimerRef.current = null
    }, 2000)
  }

  const formattedLines = String(content || '')
    .split('\n')
    .map((line, index) => (
      <p key={index} className={line.trim() === '' ? 'h-3' : 'min-h-4'}>
        {parseSimpleMarkdown(line)}
      </p>
    ))

  return (
    <div className={`flex w-full gap-3 py-3 px-1 ${isUser ? 'justify-end' : 'justify-start'}`}>
      {!isUser && (
        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
          <Sparkles className="h-4 w-4" aria-hidden="true" />
        </div>
      )}

      <div className={`flex flex-col max-w-[85%] ${isUser ? 'items-end' : 'items-start'}`}>
        <div className="mb-1 yd-eyebrow text-muted-foreground/60">
          {isUser ? 'You' : 'Desk Chat'}
        </div>

        <div
          className={`relative group rounded-lg px-3.5 py-2.5 text-xs shadow-sm leading-relaxed border ${
            isUser
              ? 'bg-primary text-primary-foreground border-primary/20 rounded-tr-none'
              : 'bg-muted/30 text-foreground border-border/40 rounded-tl-none font-sans'
          }`}
        >
          {!isUser && content && (
            <button
              type="button"
              onClick={handleCopy}
              className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded border border-border/40 bg-background/90 text-muted-foreground opacity-0 shadow-sm transition-opacity duration-200 hover:bg-background hover:text-foreground focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring group-focus-within:opacity-100 group-hover:opacity-100"
              title="Copy to clipboard"
              aria-label={copied ? 'Message copied' : 'Copy message'}
            >
              {copied ? (
                <Check className="h-3 w-3 text-green-500" aria-hidden="true" />
              ) : (
                <Copy className="h-3 w-3" aria-hidden="true" />
              )}
            </button>
          )}
          {toolCalls.length > 0 && !content && (
            <div className="space-y-1.5 yd-meta">
              {toolCalls.map((tool, idx) => (
                <div key={idx} className="flex items-center gap-2 animate-pulse bg-muted/65 p-1.5 rounded border border-border/30">
                  <Terminal className="h-3 w-3 shrink-0" aria-hidden="true" />
                  <span>{getToolDisplayLabel(tool)}</span>
                </div>
              ))}
            </div>
          )}

          {content ? (
            <div className={`space-y-1.5 select-text ${!isUser ? 'pr-7' : ''}`}>{formattedLines}</div>
          ) : (
            !toolCalls.length && isStreamingActive && (
              <div className="flex items-center gap-1.5 py-1.5 px-1.5">
                <span className="h-2 w-2 animate-bounce rounded-full bg-muted-foreground/40 [animation-delay:-0.3s]"></span>
                <span className="h-2 w-2 animate-bounce rounded-full bg-muted-foreground/40 [animation-delay:-0.15s]"></span>
                <span className="h-2 w-2 animate-bounce rounded-full bg-muted-foreground/40"></span>
              </div>
            )
          )}

          {toolCalls.length > 0 && content && (
            <div className="mt-3.5 border-t border-border/35 pt-2 flex flex-wrap gap-1">
              {toolCalls.map((tool) => (
                <Badge
                  key={tool}
                  variant="outline"
                  className="bg-muted/40 font-data text-xs scale-95 border-border/50 text-muted-foreground tracking-tight px-1.5 h-4.5"
                >
                  {tool}
                </Badge>
              ))}
            </div>
          )}
        </div>

        {ingestionId && draftActions.length > 0 && (
          <DeskChatActionCard ingestionId={ingestionId} initialActions={draftActions} />
        )}
      </div>

      {isUser && (
        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
          <User className="h-4 w-4" aria-hidden="true" />
        </div>
      )}
    </div>
  )
}
