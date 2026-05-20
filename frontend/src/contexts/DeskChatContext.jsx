import React, { createContext, useContext, useState, useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { getRouteMeta } from '@/lib/routes'
import { getActiveConvId, setActiveConvId } from '@/lib/deskChatClient'

const DeskChatContext = createContext(null)

export function DeskChatProvider({ children }) {
  const location = useLocation()
  const [isOpen, setIsOpen] = useState(false)
  const [activeConversationId, setActiveConversationIdState] = useState(getActiveConvId() || null)
  const [seed, setSeed] = useState(null) // { ref: { module, id, title, raw }, prompt: string }
  const [scope, setScope] = useState({ module: 'today', route: '/', label: 'Workspace' })

  // Sync route scope metadata with route changes
  useEffect(() => {
    const meta = getRouteMeta(location.pathname)
    if (meta) {
      setScope({
        module: meta.module || 'today',
        route: meta.path || location.pathname,
        label: meta.title || 'Workspace',
      })
    }
  }, [location.pathname])

  const open = () => setIsOpen(true)
  const close = () => {
    setIsOpen(false)
    setSeed(null)
  }
  const toggle = () => setIsOpen((prev) => !prev)

  const openWithSeed = (seedData) => {
    setSeed(seedData)
    setIsOpen(true)
  }

  const setActiveConversation = (id) => {
    setActiveConvId(id)
    setActiveConversationIdState(id)
  }

  return (
    <DeskChatContext.Provider
      value={{
        isOpen,
        setIsOpen,
        open,
        close,
        toggle,
        scope,
        seed,
        setSeed,
        activeConversationId,
        setActiveConversation,
      }}
    >
      {children}
    </DeskChatContext.Provider>
  )
}

export function useDeskChatContext() {
  const context = useContext(DeskChatContext)
  if (!context) {
    throw new Error('useDeskChatContext must be used within a DeskChatProvider')
  }
  return context
}
