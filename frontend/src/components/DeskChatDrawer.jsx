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
  
  const [input, setInput] = useState('')
  const chatEndRef = useRef(null)

  const scrollToBottom = () => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }

  // Auto-scroll when messages update or streaming state changes
  useEffect(() => {
    scrollToBottom()
  }, [messages, isStreaming])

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

  useEffect(() => {
    if (railOpen && open) {
      loadConversationsList()
    }
  }, [loadConversationsList, railOpen, open])

  // Re-fetch conversations list when active conversation changes or streaming finishes
  useEffect(() => {
    if (railOpen && open && !isStreaming) {
      loadConversationsList()
    }
  }, [activeConversationId, isStreaming, loadConversationsList, open, railOpen])

  const handleSend = () => {
    const text = input.trim()
    if (!text || isStreaming) return
    sendMessage(text)
    setInput('')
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

  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent className={`h-full flex flex-col bg-background/95 border-l border-border/80 shadow-2xl backdrop-blur-md transition-all duration-300 ${railOpen ? 'max-w-2xl' : 'max-w-md'}`}>
        <div className="flex-1 flex h-full overflow-hidden">
          {/* Collapsible Left History Rail */}
          {railOpen && (
            <div className="w-[200px] border-r border-border/40 bg-muted/5 flex flex-col h-full overflow-hidden select-none animate-in slide-in-from-left duration-200">
              <div className="p-3 border-b border-border/40 flex items-center justify-between">
                <span className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">Chat History</span>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-6 w-6 text-muted-foreground hover:text-foreground"
                  onClick={startNewConversation}
                  title="New chat"
                >
                  <span className="text-base font-semibold">+</span>
                </Button>
              </div>
              <div className="flex-1 overflow-y-auto p-2 space-y-1.5 scrollbar-thin">
                {railError && (
                  <div className="rounded border border-rose-500/20 bg-rose-50/50 p-1.5 text-[10px] text-rose-600">
                    {railError}
                  </div>
                )}
                {loadingConversations ? (
                  <div className="text-[10px] text-muted-foreground p-2">Loading threads...</div>
                ) : conversations.length === 0 ? (
                  <div className="text-[10px] text-muted-foreground/60 p-2 italic">No previous chats</div>
                ) : (
                  conversations.map((c) => {
                    const isActive = String(c.id) === String(activeConversationId)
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
                                if (event.key === 'Enter') submitRename(c.id)
                                if (event.key === 'Escape') cancelRename()
                              }}
                              aria-label="Conversation title"
                              className="min-w-0 flex-1 rounded border border-border bg-background px-1.5 py-1 text-[11px] text-foreground outline-none focus:ring-1 focus:ring-ring"
                              autoFocus
                            />
                            <Button variant="ghost" size="icon" className="h-6 w-6" title="Save title" onClick={() => submitRename(c.id)}>
                              <Check className="h-3 w-3" />
                            </Button>
                            <Button variant="ghost" size="icon" className="h-6 w-6" title="Cancel rename" onClick={cancelRename}>
                              <X className="h-3 w-3" />
                            </Button>
                          </div>
                        ) : (
                          <div className="flex items-start gap-1">
                            <button
                              type="button"
                              onClick={() => setActiveConversation(c.id)}
                              className="min-w-0 flex-1 text-left"
                            >
                              <span className="block truncate font-sans font-medium leading-tight">
                                {c.title || c.last_user_message || `Chat #${c.id}`}
                              </span>
                            </button>
                            <Button variant="ghost" size="icon" className="h-6 w-6 opacity-70 hover:opacity-100" title="Rename chat" onClick={() => beginRename(c)}>
                              <Pencil className="h-3 w-3" />
                            </Button>
                            <Button variant="ghost" size="icon" className="h-6 w-6 text-muted-foreground hover:text-rose-600 opacity-70 hover:opacity-100" title="Delete chat" onClick={() => setDeleteTarget(c)}>
                              <Trash2 className="h-3 w-3" />
                            </Button>
                          </div>
                        )}
                        <span className="text-[9px] text-muted-foreground/50 flex items-center justify-between w-full mt-0.5">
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
                    <Sparkles className="h-4.5 w-4.5" />
                  </div>
                  <div>
                    <DrawerTitle className="text-sm font-semibold tracking-tight text-foreground">
                      Desk Chat
                    </DrawerTitle>
                    <DrawerDescription className="text-xs text-muted-foreground">
                      Your conversational workspace desk assistant.
                    </DrawerDescription>
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <Button
                    variant="ghost"
                    size="icon"
                    className={`h-8 w-8 transition-colors ${railOpen ? 'text-primary bg-primary/5 hover:bg-primary/10' : 'text-muted-foreground hover:bg-muted/80'}`}
                    onClick={() => setRailOpen(!railOpen)}
                    title="Toggle Chat History"
                  >
                    <History className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 text-muted-foreground hover:text-foreground hover:bg-muted/80"
                    onClick={startNewConversation}
                    title="New chat"
                  >
                    <span className="text-lg font-medium leading-none">+</span>
                  </Button>
                </div>
              </div>
              <div className="flex items-center gap-2 mt-2">
                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[9px] font-medium bg-primary/5 text-primary border border-primary/20 select-none">
                  Active Screen: {scope.label}
                </span>
              </div>
            </DrawerHeader>

            <DrawerBody className="flex-1 overflow-y-auto px-4 py-2 space-y-4">
              {messages.map((msg) => (
                <DeskChatBubble
                  key={msg.id}
                  message={msg}
                  isStreamingActive={isStreaming && msg.id === messages[messages.length - 1].id}
                />
              ))}
              {error && (
                <div className="rounded-md border border-rose-500/20 bg-rose-50/45 dark:bg-rose-950/20 p-2 text-xs text-rose-500 flex items-center justify-between gap-2">
                  <span className="flex-1">{error}</span>
                  <Button
                    variant="outline"
                    className="h-6 px-2 text-[10px] border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 hover:text-rose-700 shrink-0 font-sans"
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
                <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-primary/10 text-primary border border-primary/20 text-[10px] font-medium w-fit max-w-full truncate select-none animate-in fade-in duration-100">
                  <Sparkles className="h-3 w-3 shrink-0" />
                  <span className="truncate">Seeded: {seed.ref.title || `${seed.ref.module} #${seed.ref.id}`}</span>
                  <button
                    onClick={() => setSeed(null)}
                    className="hover:text-foreground ml-1.5 font-bold select-none text-[12px] opacity-75 hover:opacity-100"
                    title="Clear Seed Context"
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
                  placeholder="Ask Desk Chat to query, search, or stage items..."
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
                      className="h-7 w-7 text-muted-foreground hover:bg-muted"
                    >
                      <Eraser className="h-4 w-4" />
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
                    >
                      <Square className="h-3 w-3 fill-current" />
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      size="icon"
                      onClick={handleSend}
                      disabled={!input.trim()}
                      className="h-7 w-7 bg-primary text-primary-foreground disabled:opacity-30 disabled:hover:bg-primary"
                      title="Send message"
                    >
                      <ArrowRight className="h-4 w-4" />
                    </Button>
                  )}
                </div>
              </div>
              <div className="flex justify-between items-center text-[10px] text-muted-foreground/60 px-1 font-mono tracking-tight select-none">
                <span>Enter to Send · Shift+Enter for newline</span>
                {isStreaming && <span className="animate-pulse text-primary font-semibold">SSE Streaming...</span>}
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
