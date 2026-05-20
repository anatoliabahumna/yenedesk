import { useState } from 'react'
import { Sparkles, Terminal, User, Copy, Check } from 'lucide-react'
import { DeskChatActionCard } from './DeskChatActionCard'
import { Surface } from '@/components/ui/surface'
import { Badge } from '@/components/ui/badge'

const TOOL_DESCRIPTIONS = {
  query_data: 'Analyzing finance and workout metrics database...',
  search_notes_semantic: 'Searching your notes and journals using vector semantic matching...',
  answer_query: 'Synthesizing workspace knowledge...',
  edit_task: 'Locating and preparing task modifications...',
  edit_finance_transaction: 'Locating and updating transaction details...',
  create_note: 'Staging new note draft...',
  create_task: 'Staging new task draft...',
  log_expense: 'Staging new finance transaction...',
  log_workout: 'Staging new workout log...',
  log_meal: 'Staging new meal plan...',
}

function getToolDisplayLabel(toolName) {
  return TOOL_DESCRIPTIONS[toolName] || `Executing workspace tool: ${toolName}...`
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

  const handleCopy = () => {
    if (!content) return
    navigator.clipboard.writeText(content)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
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
          <Sparkles className="h-4 w-4" />
        </div>
      )}

      <div className={`flex flex-col max-w-[85%] ${isUser ? 'items-end' : 'items-start'}`}>
        <div className="text-[10px] text-muted-foreground/60 mb-1 font-mono tracking-wider uppercase">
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
              onClick={handleCopy}
              className="absolute top-1.5 right-1.5 p-1 rounded bg-background/90 hover:bg-background border border-border/40 text-muted-foreground hover:text-foreground opacity-0 group-hover:opacity-100 transition-opacity duration-200 shadow-sm"
              title="Copy to clipboard"
            >
              {copied ? (
                <Check className="h-3 w-3 text-green-500" />
              ) : (
                <Copy className="h-3 w-3" />
              )}
            </button>
          )}
          {toolCalls.length > 0 && !content && (
            <div className="space-y-1.5 font-mono text-[10px] text-muted-foreground">
              {toolCalls.map((tool, idx) => (
                <div key={idx} className="flex items-center gap-2 animate-pulse bg-muted/65 p-1.5 rounded border border-border/30">
                  <Terminal className="h-3 w-3 shrink-0" />
                  <span>{getToolDisplayLabel(tool)}</span>
                </div>
              ))}
            </div>
          )}

          {content ? (
            <div className="space-y-1.5 select-text">{formattedLines}</div>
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
                  className="bg-muted/40 font-mono text-[9px] scale-95 border-border/50 text-muted-foreground tracking-tight px-1.5 h-4.5"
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
          <User className="h-4 w-4" />
        </div>
      )}
    </div>
  )
}
