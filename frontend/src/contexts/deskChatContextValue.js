import { createContext, useContext } from 'react'

export const DeskChatContext = createContext(null)

export function useOptionalDeskChatContext() {
  return useContext(DeskChatContext)
}

export function useDeskChatContext() {
  const context = useContext(DeskChatContext)
  if (!context) {
    throw new Error('useDeskChatContext must be used within a DeskChatProvider')
  }
  return context
}
