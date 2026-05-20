import { useCallback } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { apiJson, apiJsonRequest } from '@/lib/api'

const inboxQueryKey = ['inbox']

export function useInboxData() {
  const queryClient = useQueryClient()
  const inboxQuery = useQuery({
    queryKey: inboxQueryKey,
    queryFn: ({ signal }) => apiJson('/api/inbox', { signal }, 'Failed to load inbox'),
  })

  const invalidateInbox = useCallback(
    () => queryClient.invalidateQueries({ queryKey: inboxQueryKey }),
    [queryClient],
  )

  const invalidateWorkspace = useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['inbox'] }),
      queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
      queryClient.invalidateQueries({ queryKey: ['tasks'] }),
      queryClient.invalidateQueries({ queryKey: ['finance'] }),
      queryClient.invalidateQueries({ queryKey: ['fitness'] }),
      queryClient.invalidateQueries({ queryKey: ['meals'] }),
      queryClient.invalidateQueries({ queryKey: ['notes'] }),
    ])
  }, [queryClient])

  const confirmMutation = useMutation({
    mutationFn: (ingestionId) =>
      apiJsonRequest(`/api/inbox/${ingestionId}/confirm`, { method: 'POST' }, 'Failed to confirm capture'),
    onSuccess: invalidateWorkspace,
  })

  const cancelMutation = useMutation({
    mutationFn: (ingestionId) =>
      apiJsonRequest(`/api/inbox/${ingestionId}/cancel`, { method: 'POST' }, 'Failed to cancel capture'),
    onSuccess: invalidateInbox,
  })

  const updateMutation = useMutation({
    mutationFn: ({ ingestionId, draftActions }) =>
      apiJsonRequest(
        `/api/inbox/${ingestionId}`,
        {
          method: 'PATCH',
          body: {
            draft_actions: draftActions,
          },
        },
        'Failed to update capture',
      ),
    onSuccess: invalidateInbox,
  })

  const fetchInbox = useCallback(
    () => inboxQuery.refetch(),
    [inboxQuery],
  )

  const confirmIngestion = useCallback(
    (ingestionId) => confirmMutation.mutateAsync(ingestionId),
    [confirmMutation],
  )

  const cancelIngestion = useCallback(
    (ingestionId) => cancelMutation.mutateAsync(ingestionId),
    [cancelMutation],
  )

  const updateIngestion = useCallback(
    (ingestionId, draftActions) => updateMutation.mutateAsync({ ingestionId, draftActions }),
    [updateMutation],
  )

  const data = inboxQuery.data || {}

  return {
    pending: Array.isArray(data.pending) ? data.pending : [],
    recent: Array.isArray(data.recent) ? data.recent : [],
    isLoading: inboxQuery.isLoading,
    fetchInbox,
    confirmIngestion,
    cancelIngestion,
    updateIngestion,
  }
}
