import { useCallback, useEffect, useRef, useState } from 'react'
import { apiFetch, onUnauthorized } from '@/lib/api'
import {
  getActiveConvId,
  setActiveConvId,
  clearActiveConvId,
  getMessages,
  createNewConversation,
  getDeskHeaders,
} from '@/lib/deskChatClient'
import { useDeskChatContext } from '@/contexts/DeskChatContext'

export const getWelcomeMessage = (scopeLabel) => {
  const label = scopeLabel && scopeLabel !== 'Today' ? scopeLabel : 'your workspace'
  return {
    id: 'welcome',
    role: 'assistant',
    content: `Hello! I am your YeneDesk Desk Chat. Ask about ${label}, or anything else. I can search notes semantically, run queries, and stage actions.`,
  }
}

export function useDeskChat() {
  const [messages, setMessages] = useState([])
  const [isStreaming, setIsStreaming] = useState(false)
  const [error, setError] = useState(null)
  
  const abortControllerRef = useRef(null)

  // Retrieve optional context with graceful fallback for tests/out-of-provider flows
  let context = null
  try {
    context = useDeskChatContext()
  } catch (e) {
    // Ignored in test setups without DeskChatProvider
  }

  const scope = context?.scope || { module: 'today', route: '/', label: 'Workspace' }
  const seed = context?.seed || null
  const setSeed = context?.setSeed || (() => {})
  const activeConversationId = context?.activeConversationId || getActiveConvId() || null
  const setActiveConversationId = context?.setActiveConversation || setActiveConvId

  const stopStreaming = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort()
      abortControllerRef.current = null
    }
    setIsStreaming(false)
  }, [])

  const clearChat = useCallback(() => {
    stopStreaming()
    clearActiveConvId()
    if (context?.setActiveConversation) {
      context.setActiveConversation(null)
    }
    setMessages([getWelcomeMessage(scope.label)])
    setError(null)
  }, [stopStreaming, scope.label, context])

  const mapServerMessages = useCallback((serverMsgs) => {
    if (!serverMsgs || serverMsgs.length === 0) {
      return [getWelcomeMessage(scope.label)]
    }
    return serverMsgs.map((msg) => {
      let toolCalls = []
      if (msg.tool_calls_json) {
        try {
          const parsed = typeof msg.tool_calls_json === 'string'
            ? JSON.parse(msg.tool_calls_json)
            : msg.tool_calls_json
          if (Array.isArray(parsed)) {
            toolCalls = parsed.map((tc) => tc.name || tc.function?.name || tc).filter(Boolean)
          }
        } catch (e) {
          console.error('Error parsing tool_calls_json:', e)
        }
      }
      return {
        id: msg.id || `msg-${Date.now()}-${Math.random()}`,
        role: msg.role,
        content: msg.content || '',
        toolCalls,
        mode: msg.tool_calls_json ? 'query' : 'assistant', // fallback mode
        ingestionId: msg.ingestionId || null,
        draftActions: msg.draftActions || [],
      }
    })
  }, [scope.label])

  const loadHistory = useCallback(async (customId) => {
    const id = customId || activeConversationId
    if (!id) {
      setMessages([getWelcomeMessage(scope.label)])
      return
    }

    try {
      setError(null)
      const data = await getMessages(id, { limit: 50 })
      if (data && data.messages) {
        const mapped = mapServerMessages(data.messages)
        setMessages(mapped.length > 0 ? mapped : [getWelcomeMessage(scope.label)])
      }
    } catch (err) {
      console.error('Failed to load chat history:', err)
      setError('Could not load chat history.')
    }
  }, [activeConversationId, scope.label, mapServerMessages])

  const setActiveConversation = useCallback((id) => {
    setActiveConversationId(id)
    loadHistory(id)
  }, [setActiveConversationId, loadHistory])

  const startNewConversation = useCallback(async () => {
    stopStreaming()
    setError(null)
    try {
      const data = await createNewConversation()
      if (data && data.conversation) {
        setActiveConversationId(data.conversation.id)
        setMessages([getWelcomeMessage(scope.label)])
      }
    } catch (err) {
      console.error('Failed to create new conversation:', err)
      setError('Could not create new conversation.')
    }
  }, [stopStreaming, scope.label, setActiveConversationId])

  const sendMessage = useCallback(async (question) => {
    if (!question || !question.trim()) return

    stopStreaming()
    setError(null)
    setIsStreaming(true)

    const userMessageId = `msg-user-${Date.now()}`
    const assistantMessageId = `msg-assistant-${Date.now()}`

    const userMsg = {
      id: userMessageId,
      role: 'user',
      content: question,
    }

    const placeholderAssistantMsg = {
      id: assistantMessageId,
      role: 'assistant',
      content: '',
      toolCalls: [],
      mode: 'assistant',
      ingestionId: null,
      draftActions: [],
    }

    // Set local messages immediately, maintaining previous history or welcome message
    setMessages((prev) => {
      const filtered = prev.filter((m) => m.id !== 'welcome')
      return [...filtered, userMsg, placeholderAssistantMsg]
    })

    const controller = new AbortController()
    abortControllerRef.current = controller

    // Keep seed in local closure so we can clear context seed immediately
    const activeSeed = seed
    setSeed(null)

    try {
      const headers = getDeskHeaders({
        headers: {
          'Accept': 'text/event-stream',
        }
      })

      const response = await apiFetch('/api/ai/ask', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          question,
          scope: { module: scope.module, route: scope.route },
          contextRef: activeSeed?.ref || undefined,
        }),
        signal: controller.signal,
      })

      if (!response.ok) {
        throw new Error(`Failed to send message: ${response.statusText || response.status}`)
      }

      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''
      let assistantText = ''
      let activeTools = []

      while (true) {
        const { done, value } = await reader.read()
        if (done) break

        buffer += decoder.decode(value, { stream: true })
        const lines = buffer.split('\n')
        buffer = lines.pop() || ''

        let currentEvent = null

        for (const line of lines) {
          const trimmed = line.trim()
          if (!trimmed) continue

          if (trimmed.startsWith('event:')) {
            currentEvent = trimmed.slice(6).trim()
          } else if (trimmed.startsWith('data:')) {
            const dataString = trimmed.slice(5).trim()
            if (!dataString) continue

            try {
              const payload = JSON.parse(dataString)

              if (currentEvent === 'token') {
                if (payload?.delta) {
                  assistantText += payload.delta
                  setMessages((prev) =>
                    prev.map((msg) =>
                      msg.id === assistantMessageId
                        ? { ...msg, content: assistantText }
                        : msg
                    )
                  )
                }
              } else if (currentEvent === 'tool_call') {
                const toolName = payload?.tool_call?.name
                if (toolName && !activeTools.includes(toolName)) {
                  activeTools = [...activeTools, toolName]
                  setMessages((prev) =>
                    prev.map((msg) =>
                      msg.id === assistantMessageId
                        ? { ...msg, toolCalls: activeTools }
                        : msg
                    )
                  )
                }
              } else if (currentEvent === 'done') {
                setMessages((prev) =>
                  prev.map((msg) =>
                    msg.id === assistantMessageId
                      ? {
                          ...msg,
                          content: payload?.reply || msg.content,
                          mode: payload?.mode || msg.mode,
                          ingestionId: payload?.ingestionId || null,
                          draftActions: payload?.draftActions || [],
                        }
                      : msg
                  )
                )
              }
            } catch (e) {
              console.error('Error parsing SSE payload JSON:', e)
            }
          }
        }
      }
    } catch (err) {
      if (err.name === 'AbortError') {
        console.log('Chat request aborted')
        return
      }
      setError(err.message || 'An error occurred during chat streaming.')
      setMessages((prev) =>
        prev.map((msg) =>
          msg.id === assistantMessageId
            ? { ...msg, content: 'Failed to complete request. Please try again.' }
            : msg
        )
      )
    } finally {
      setIsStreaming(false)
      abortControllerRef.current = null
    }
  }, [stopStreaming, scope.module, scope.route, seed, setSeed])

  // Sync active conversation changes
  useEffect(() => {
    if (activeConversationId) {
      loadHistory(activeConversationId)
    } else {
      setMessages([getWelcomeMessage(scope.label)])
    }
  }, [activeConversationId, loadHistory, scope.label])

  // Ensure welcome message updates dynamically when scope changes and no real messages exist
  useEffect(() => {
    if (!activeConversationId && (messages.length === 0 || (messages.length === 1 && messages[0].id === 'welcome'))) {
      setMessages([getWelcomeMessage(scope.label)])
    }
  }, [scope.label, activeConversationId])

  // Wire 401 unauthenticated listener
  useEffect(() => {
    const unsubscribe = onUnauthorized(() => {
      stopStreaming()
      clearActiveConvId()
      if (context?.setActiveConversation) {
        context.setActiveConversation(null)
      }
      setMessages([getWelcomeMessage(scope.label)])
      setError(null)
    })
    return () => {
      unsubscribe()
    }
  }, [stopStreaming, scope.label, context])

  const retry = useCallback(() => {
    setError(null)
    const userMsgs = messages.filter((m) => m.role === 'user')
    if (userMsgs.length === 0) return
    const lastUserContent = userMsgs[userMsgs.length - 1].content

    // Clean up the last failed attempt (the last user message and the failed assistant message)
    setMessages((prev) => {
      const lastUserIdx = prev.findLastIndex((m) => m.role === 'user')
      if (lastUserIdx !== -1) {
        return prev.slice(0, lastUserIdx)
      }
      return prev
    })

    sendMessage(lastUserContent)
  }, [messages, sendMessage])

  return {
    messages,
    setMessages,
    isStreaming,
    error,
    sendMessage,
    stopStreaming,
    clearChat,
    loadHistory,
    setActiveConversation,
    startNewConversation,
    retry,
  }
}
