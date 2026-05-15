import { useCallback, useEffect, useState } from 'react'
import { apiJson, apiJsonRequest } from '@/lib/api'

export function useInboxData(toast) {
  const [pending, setPending] = useState([])
  const [recent, setRecent] = useState([])
  const [isLoading, setIsLoading] = useState(true)

  const fetchInbox = useCallback(async (signal) => {
    try {
      setIsLoading(true)
      const data = await apiJson('/api/inbox', { signal }, 'Failed to load inbox')
      setPending(Array.isArray(data?.pending) ? data.pending : [])
      setRecent(Array.isArray(data?.recent) ? data.recent : [])
    } catch (error) {
      if (error.name !== 'AbortError') {
        toast.error('Inbox load failed', error.message)
      }
    } finally {
      setIsLoading(false)
    }
  }, [toast])

  useEffect(() => {
    const controller = new AbortController()
    fetchInbox(controller.signal)
    return () => controller.abort()
  }, [fetchInbox])

  const confirmIngestion = async (ingestionId) => {
    await apiJsonRequest(`/api/inbox/${ingestionId}/confirm`, { method: 'POST' }, 'Failed to confirm capture')
    await fetchInbox()
  }

  const cancelIngestion = async (ingestionId) => {
    await apiJsonRequest(`/api/inbox/${ingestionId}/cancel`, { method: 'POST' }, 'Failed to cancel capture')
    await fetchInbox()
  }

  const updateIngestion = async (ingestionId, draftActions) => {
    await apiJsonRequest(
      `/api/inbox/${ingestionId}`,
      {
        method: 'PATCH',
        body: {
          draft_actions: draftActions,
        },
      },
      'Failed to update capture',
    )
    await fetchInbox()
  }

  return {
    pending,
    recent,
    isLoading,
    fetchInbox,
    confirmIngestion,
    cancelIngestion,
    updateIngestion,
  }
}
