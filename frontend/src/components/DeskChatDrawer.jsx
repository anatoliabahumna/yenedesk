import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowRight, Check, Eraser, History, Pencil, Sparkles, Square, Trash2, X } from 'lucide-react'
import {
  Drawer,
  DrawerBody,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from '@/components/ui/drawer'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { useDeskChat } from '@/hooks/useDeskChat'
import { useDeskChatContext } from '@/contexts/deskChatContextValue'
import { deleteConversation, listConversations, renameConversation } from '@/lib/deskChatClient'
import { DeleteConfirmDialog } from '@/components/app/DeleteConfirmDialog'
import { DeskChatBubble } from './DeskChatBubble'

function getFocusableElements(container) {
  if (!container) return []
  return Array.from(container.querySelectorAll(
    'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
  )).filter((element) => element instanceof HTMLElement && element.getAttribute('aria-hidden') !== 'true')
}

function getMediaQuery(query) {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return null

  return window.matchMedia(query)
}

function getPrefersReducedMotion() {
  return Boolean(getMediaQuery('(prefers-reduced-motion: reduce)')?.matches)
}

function usePrefersReducedMotion() {
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(getPrefersReducedMotion)

  useEffect(() => {
    const mediaQuery = getMediaQuery('(prefers-reduced-motion: reduce)')
    if (!mediaQuery) return undefined

    const syncPreference = () => setPrefersReducedMotion(mediaQuery.matches)
    syncPreference()
    if (typeof mediaQuery.addEventListener === 'function') {
      mediaQuery.addEventListener('change', syncPreference)
    } else if (typeof mediaQuery.addListener === 'function') {
      mediaQuery.addListener?.(syncPreference)
    }

    return () => {
      if (typeof mediaQuery.removeEventListener === 'function') {
        mediaQuery.removeEventListener('change', syncPreference)
      } else if (typeof mediaQuery.removeListener === 'function') {
        mediaQuery.removeListener?.(syncPreference)
      }
    }
  }, [])

  return prefersReducedMotion
}

export function DeskChatDrawer({ open, onOpenChange }) {
  const {
    messages,
    isStreaming,
    error,
    sendMessage,
    stopStreaming,
    clearChat,
    setActiveConversation,
    startNewConversation,
    retry,
  } = useDeskChat()

  const { scope, seed, setSeed, activeConversationId } = useDeskChatContext()
  const [railOpen, setRailOpen] = useState(false)
  const [conversations, setConversations] = useState([])
  const [loadingConversations, setLoadingConversations] = useState(false)
  const [editingConversationId, setEditingConversationId] = useState(null)
  const [editingTitle, setEditingTitle] = useState('')
  const [railError, setRailError] = useState(null)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deletingConversationId, setDeletingConversationId] = useState(null)
  const [isCompactRail, setIsCompactRail] = useState(false)
  const prefersReducedMotion = usePrefersReducedMotion()
  
  const [input, setInput] = useState('')
  const chatEndRef = useRef(null)
  const railRef = useRef(null)
  const railReturnFocusRef = useRef(null)
  const shouldAutoScrollRef = useRef(true)

  const scrollToBottom = useCallback((behavior = 'auto') => {
    if (!shouldAutoScrollRef.current) return
    chatEndRef.current?.scrollIntoView({ behavior })
  }, [])

  const handleMessagesScroll = (event) => {
    const { clientHeight, scrollHeight, scrollTop } = event.currentTarget
    shouldAutoScrollRef.current = scrollHeight - scrollTop - clientHeight < 80
  }

  useEffect(() => {
    const mediaQuery = getMediaQuery('(max-width: 639px)')
    if (!mediaQuery) return undefined

    const sync = () => setIsCompactRail(mediaQuery.matches)
    sync()
    if (typeof mediaQuery.addEventListener === 'function') {
      mediaQuery.addEventListener('change', sync)
    } else if (typeof mediaQuery.addListener === 'function') {
      mediaQuery.addListener?.(sync)
    }
    return () => {
      if (typeof mediaQuery.removeEventListener === 'function') {
        mediaQuery.removeEventListener('change', sync)
      } else if (typeof mediaQuery.removeListener === 'function') {
        mediaQuery.removeListener?.(sync)
      }
    }
  }, [])

  // Auto-scroll when messages update or streaming state changes
  useEffect(() => {
    scrollToBottom(prefersReducedMotion || isStreaming ? 'auto' : 'smooth')
  }, [isStreaming, messages, prefersReducedMotion, scrollToBottom])

  useEffect(() => {
    if (open) {
      shouldAutoScrollRef.current = true
      scrollToBottom('auto')
    }
  }, [open, scrollToBottom])

  // Pre-fill input when click sparkles seeding occurs
  useEffect(() => {
    if (seed && seed.prompt) {
      setInput((prev) => (prev ? prev : seed.prompt))
    }
  }, [seed])

  // Lazy-load history rail only when rail is open
  const loadConversationsList = useCallback(async () => {
    setLoadingConversations(true)
    setRailError(null)
    try {
      const res = await listConversations({ limit: 50 })
      if (res && res.conversations) {
        setConversations(res.conversations)
      }
    } catch (e) {
      console.error('Failed to load conversations list', e)
      setRailError('Could not load chats.')
    } finally {
      setLoadingConversations(false)
    }
  }, [])

  // Lazy-load history and refresh it when the active conversation changes or streaming finishes.
  useEffect(() => {
    if (railOpen && open && !isStreaming) {
      loadConversationsList()
    }
  }, [activeConversationId, isStreaming, loadConversationsList, open, railOpen])

  const handleSend = () => {
    const text = input.trim()
    if (!text || isStreaming) return
    shouldAutoScrollRef.current = true
    sendMessage(text)
    setInput('')
  }

  const handleStartNewConversation = () => {
    shouldAutoScrollRef.current = true
    startNewConversation()
  }

  const handleSelectConversation = (conversationId) => {
    shouldAutoScrollRef.current = true
    setActiveConversation(conversationId)
    if (isCompactRail) setRailOpen(false)
  }

  const beginRename = (conversation) => {
    setEditingConversationId(conversation.id)
    setEditingTitle(conversation.title || conversation.last_user_message || `Chat #${conversation.id}`)
    setRailError(null)
  }

  const cancelRename = () => {
    setEditingConversationId(null)
    setEditingTitle('')
  }

  const submitRename = async (conversationId) => {
    const title = editingTitle.trim()
    if (!title) return
    const previous = conversations
    setConversations((items) => items.map((item) => (
      item.id === conversationId ? { ...item, title } : item
    )))
    cancelRename()
    try {
      await renameConversation(conversationId, title)
      await loadConversationsList()
    } catch (e) {
      console.error('Failed to rename conversation', e)
      setConversations(previous)
      setRailError('Rename failed.')
      await loadConversationsList()
    }
  }

  const confirmDeleteConversation = async () => {
    if (!deleteTarget) return
    const conversationId = deleteTarget.id
    const previous = conversations
    setRailError(null)
    setDeletingConversationId(conversationId)
    setConversations((items) => items.filter((item) => item.id !== conversationId))
    try {
      await deleteConversation(conversationId)
      if (String(conversationId) === String(activeConversationId)) {
        clearChat()
      }
      setDeleteTarget(null)
      await loadConversationsList()
    } catch (e) {
      console.error('Failed to delete conversation', e)
      setConversations(previous)
      setRailError('Delete failed.')
      await loadConversationsList()
    } finally {
      setDeletingConversationId(null)
    }
  }

  const handleKeyDown = (event) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      handleSend()
    }
  }

  const conversationLabel = (conversation) => (
    conversation.title || conversation.last_user_message || `Chat #${conversation.id}`
  )

  useEffect(() => {
    if (!open || !railOpen || !isCompactRail) return undefined
    railReturnFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    window.requestAnimationFrame(() => {
      const firstAction = getFocusableElements(railRef.current)[0]
      ;(firstAction || railRef.current)?.focus()
    })

    return () => {
      railReturnFocusRef.current?.focus?.()
    }
  }, [isCompactRail, open, railOpen])

  const handleRailKeyDown = (event) => {
    if (event.key === 'Escape') {
      event.preventDefault()
      setRailOpen(false)
      return
    }
    if (!isCompactRail || event.key !== 'Tab') return

    const focusable = getFocusableElements(event.currentTarget)
    if (!focusable.length) {
      event.preventDefault()
      return
    }

    const first = focusable[0]
    const last = focusable[focusable.length - 1]
    const activeElement = document.activeElement

    if (event.shiftKey && (activeElement === first || activeElement === event.currentTarget)) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && (activeElement === last || activeElement === event.currentTarget)) {
      event.preventDefault()
      first.focus()
    }
  }

  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent
        hideClose={railOpen && isCompactRail}
        className={`h-full flex flex-col bg-background/95 border-l border-border/80 shadow-2xl backdrop-blur-md transition-all duration-300 ${railOpen ? 'max-w-md sm:max-w-2xl' : 'max-w-md'}`}
      >
        <div className="relative flex-1 flex h-full overflow-hidden">
          {/* Collapsible Left History Rail */}
          {railOpen && (
            <div
              ref={railRef}
              role={isCompactRail ? 'region' : undefined}
              aria-label={isCompactRail ? 'Chat history' : undefined}
              tabIndex={isCompactRail ? -1 : undefined}
              onKeyDown={handleRailKeyDown}
              className="absolute inset-0 z-10 flex h-full w-full flex-col overflow-hidden border-r border-border/40 bg-background select-none animate-in slide-in-from-left duration-200 sm:relative sm:inset-auto sm:z-auto sm:w-[220px] sm:bg-muted/5"
            >
              <div className="p-3 border-b border-border/40 flex items-center justify-between">
                <span className="yd-eyebrow">Chat history</span>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7 text-muted-foreground hover:text-foreground sm:hidden"
                  onClick={() => setRailOpen(false)}
                  title="Close chat history"
                  aria-label="Close chat history"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-6 w-6 text-muted-foreground hover:text-foreground"
                  onClick={handleStartNewConversation}
                  aria-label="New chat"
                >
                  <span className="text-base font-semibold">+</span>
                </Button>
              </div>
              <div className="flex-1 overflow-y-auto p-2 space-y-1.5 scrollbar-thin">
                {railError && (
                  <div role="alert" className="rounded border border-rose-500/20 bg-rose-50/50 p-1.5 text-xs text-rose-600">
                    {railError}
                  </div>
                )}
                {loadingConversations ? (
                  <div className="p-2 text-xs text-muted-foreground" role="status" aria-live="polite">Loading chats…</div>
                ) : conversations.length === 0 ? (
                  <div className="p-2 text-xs italic text-muted-foreground/60">No chats yet</div>
                ) : (
                  conversations.map((c) => {
                    const isActive = String(c.id) === String(activeConversationId)
                    const label = conversationLabel(c)
                    return (
                      <div
                        key={c.id}
                        className={`w-full p-2 rounded-md transition-colors flex flex-col gap-1 group text-xs ${
                          isActive
                            ? 'bg-primary/10 text-primary font-medium border border-primary/20'
                            : 'hover:bg-muted/60 text-muted-foreground hover:text-foreground border border-transparent'
                        }`}
                      >
                        {editingConversationId === c.id ? (
                          <div className="flex items-center gap-1">
                            <input
                              value={editingTitle}
                              onChange={(event) => setEditingTitle(event.target.value)}
                              onKeyDown={(event) => {
                                if (event.key === 'Enter') {
                                  event.stopPropagation()
                                  submitRename(c.id)
                                }
                                if (event.key === 'Escape') {
                                  event.stopPropagation()
                                  cancelRename()
                                }
                              }}
                              aria-label="Conversation title"
                              className="min-w-0 flex-1 rounded border border-border bg-background px-1.5 py-1 text-xs text-foreground outline-none focus:ring-1 focus:ring-ring"
                              autoFocus
                            />
                            <Button variant="ghost" size="icon" className="h-6 w-6" title="Save title" aria-label={`Save title for ${label}`} onClick={() => submitRename(c.id)}>
                              <Check className="h-3 w-3" aria-hidden="true" />
                            </Button>
                            <Button variant="ghost" size="icon" className="h-6 w-6" title="Cancel rename" aria-label={`Cancel renaming ${label}`} onClick={cancelRename}>
                              <X className="h-3 w-3" aria-hidden="true" />
                            </Button>
                          </div>
                        ) : (
                          <div className="flex items-start gap-1">
                            <button
                              type="button"
                              onClick={() => handleSelectConversation(c.id)}
                              aria-current={isActive ? 'true' : undefined}
                              aria-label={`Open ${label}`}
                              className="min-h-7 min-w-0 flex-1 rounded px-1.5 py-1 text-left transition-colors hover:bg-background/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1"
                            >
                              <span className="block truncate font-sans font-medium leading-tight">
                                {label}
                              </span>
                            </button>
                            <Button variant="ghost" size="icon" className="h-6 w-6 opacity-70 hover:opacity-100" title="Rename chat" aria-label={`Rename ${label}`} onClick={() => beginRename(c)}>
                              <Pencil className="h-3 w-3" aria-hidden="true" />
                            </Button>
                            <Button variant="ghost" size="icon" className="h-6 w-6 text-muted-foreground hover:text-rose-600 opacity-70 hover:opacity-100" title="Delete chat" aria-label={`Delete ${label}`} onClick={() => setDeleteTarget(c)}>
                              <Trash2 className="h-3 w-3" aria-hidden="true" />
                            </Button>
                          </div>
                        )}
                        <span className="mt-0.5 flex w-full items-center justify-between yd-meta text-muted-foreground/50">
                          <span>{new Date(c.updated_at).toLocaleDateString()}</span>
                          <span>{c.message_count} msgs</span>
                        </span>
                      </div>
                    )
                  })
                )}
              </div>
            </div>
          )}

          {/* Core Chat Console */}
          <div className="flex-1 flex flex-col h-full overflow-hidden">
            <DrawerHeader className="border-b border-border/40 pb-3 flex flex-col">
              <div className="flex items-center justify-between w-full">
                <div className="flex items-center gap-2">
                  <div className="flex h-8 w-8 items-center justify-center rounded-md bg-primary/10 text-primary">
                    <Sparkles className="h-4.5 w-4.5" aria-hidden="true" />
                  </div>
                  <div>
                    <DrawerTitle className="text-sm font-semibold tracking-tight text-foreground">
                      Desk Chat
                    </DrawerTitle>
                    <DrawerDescription className="text-xs text-muted-foreground">
                      Ask about tasks, notes, finance, meals, and workouts.
                    </DrawerDescription>
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <Button
                    variant="ghost"
                    size="icon"
                    className={`h-8 w-8 transition-colors ${railOpen ? 'text-primary bg-primary/5 hover:bg-primary/10' : 'text-muted-foreground hover:bg-muted/80'}`}
                    onClick={() => setRailOpen(!railOpen)}
                    aria-label="Toggle chat history"
                    aria-expanded={railOpen}
                  >
                    <History className="h-4 w-4" aria-hidden="true" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 text-muted-foreground hover:text-foreground hover:bg-muted/80"
                    onClick={handleStartNewConversation}
                    aria-label="New chat"
                  >
                    <span className="text-lg font-medium leading-none">+</span>
                  </Button>
                </div>
              </div>
              <div className="flex items-center gap-2 mt-2">
                <span className="inline-flex items-center rounded-full border border-primary/20 bg-primary/5 px-2 py-0.5 text-xs font-medium text-primary select-none">
                  Context: {scope.label}
                </span>
              </div>
            </DrawerHeader>

            <DrawerBody
              role="log"
              aria-label="Chat messages"
              aria-live="polite"
              aria-relevant="additions text"
              className="flex-1 overflow-y-auto px-4 py-2 space-y-4"
              onScroll={handleMessagesScroll}
            >
              {messages.map((msg) => (
                <DeskChatBubble
                  key={msg.id}
                  message={msg}
                  isStreamingActive={isStreaming && msg.id === messages[messages.length - 1].id}
                />
              ))}
              {error && (
                <div className="rounded-md border border-rose-500/20 bg-rose-50/45 dark:bg-rose-950/20 p-2 text-xs text-rose-500 flex items-center justify-between gap-2">
                  <span role="alert" className="flex-1">{error}</span>
                  <Button
                    type="button"
                    variant="outline"
                    className="h-6 shrink-0 border-rose-500/30 px-2 font-sans text-xs text-rose-600 hover:bg-rose-500/10 hover:text-rose-700 dark:text-rose-400"
                    onClick={retry}
                  >
                    Retry
                  </Button>
                </div>
              )}
              <div ref={chatEndRef} className="h-2" />
            </DrawerBody>

            <div className="border-t border-border/40 p-4 bg-muted/20 space-y-2">
              {/* Seed context chip */}
              {seed && seed.ref && (
                <div className="flex w-fit max-w-full animate-in items-center gap-1.5 truncate rounded-full border border-primary/20 bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary fade-in select-none duration-100">
                  <Sparkles className="h-3 w-3 shrink-0" aria-hidden="true" />
                  <span className="truncate">Context: {seed.ref.title || `${seed.ref.module} #${seed.ref.id}`}</span>
                  <button
                    type="button"
                    onClick={() => setSeed(null)}
                    className="ml-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold opacity-75 transition-colors hover:bg-primary/10 hover:text-foreground hover:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    title="Clear context"
                    aria-label="Clear chat context"
                  >
                    ×
                  </button>
                </div>
              )}

              <div className="relative flex items-end rounded-md border border-border bg-background focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-1 focus-within:border-primary/50 transition-all shadow-sm">
                <Textarea
                  className="flex-1 min-h-11 max-h-28 border-0 bg-transparent py-2.5 pl-3 pr-20 text-xs focus-visible:ring-0 focus-visible:ring-offset-0 resize-none font-sans"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder="Ask Desk Chat to search, summarize, or stage items…"
                  aria-label="Desk Chat message"
                  rows={1}
                />
                <div className="absolute right-2.5 bottom-2 flex gap-1.5 items-center select-none">
                  {messages.length > 1 && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={clearChat}
                      title="Clear chat history"
                      aria-label="Clear chat history"
                      className="h-7 w-7 text-muted-foreground hover:bg-muted"
                    >
                      <Eraser className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  )}
                  {isStreaming ? (
                    <Button
                      type="button"
                      variant="destructive"
                      size="icon"
                      onClick={stopStreaming}
                      className="h-7 w-7 text-white"
                      title="Stop generation"
                      aria-label="Stop generation"
                    >
                      <Square className="h-3 w-3 fill-current" aria-hidden="true" />
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      size="icon"
                      onClick={handleSend}
                      disabled={!input.trim()}
                      className="h-7 w-7 bg-primary text-primary-foreground disabled:opacity-30 disabled:hover:bg-primary"
                      title="Send message"
                      aria-label="Send message"
                    >
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  )}
                </div>
              </div>
              <div className="flex items-center justify-between px-1 yd-meta text-muted-foreground/60 select-none">
                <span>Enter to send · Shift+Enter for newline</span>
                {isStreaming && <span className="animate-pulse text-primary font-semibold">Generating…</span>}
              </div>
            </div>
          </div>
        </div>
      </DrawerContent>
      <DeleteConfirmDialog
        isOpen={Boolean(deleteTarget)}
        onClose={(open) => {
          if (!open && !deletingConversationId) setDeleteTarget(null)
        }}
        onConfirm={confirmDeleteConversation}
        isDeleting={Boolean(deletingConversationId)}
        title="Delete chat?"
        description="This permanently removes the selected conversation and its messages."
      />
    </Drawer>
  )
}
