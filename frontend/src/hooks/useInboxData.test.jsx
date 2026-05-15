import { renderHook, waitFor } from '@testing-library/react'
import { QueryClientProvider } from '@tanstack/react-query'
import { act } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { useInboxData } from './useInboxData'
import { createQueryClient } from '@/lib/query'
import { mockJsonResponse } from '@/test/http'

function createWrapper() {
  const queryClient = createQueryClient()

  return function Wrapper({ children }) {
    return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  }
}

describe('useInboxData', () => {
  it('loads inbox data and refreshes after confirming an ingestion', async () => {
    globalThis.fetch = vi
      .fn()
      .mockImplementationOnce(() => mockJsonResponse({
        pending: [{ id: 1, raw_text: 'capture this' }],
        recent: [],
      }))
      .mockImplementationOnce(() => mockJsonResponse({ ok: true }))
      .mockImplementationOnce(() => mockJsonResponse({
        pending: [],
        recent: [{ id: 1, raw_text: 'capture this', status: 'confirmed' }],
      }))

    const { result } = renderHook(() => useInboxData(), { wrapper: createWrapper() })

    await waitFor(() => expect(result.current.isLoading).toBe(false))
    expect(result.current.pending).toEqual([{ id: 1, raw_text: 'capture this' }])

    await act(async () => {
      await result.current.confirmIngestion(1)
    })

    await waitFor(() => expect(result.current.pending).toEqual([]))
    expect(result.current.recent).toEqual([{ id: 1, raw_text: 'capture this', status: 'confirmed' }])
  })

  it('sends edited draft actions without corrupting cached data on errors', async () => {
    const draftActions = [{ kind: 'note', title: 'Updated', content: 'Body' }]
    globalThis.fetch = vi
      .fn()
      .mockImplementationOnce(() => mockJsonResponse({
        pending: [{ id: 2, raw_text: 'edit this', draft_actions: [] }],
        recent: [],
      }))
      .mockImplementationOnce(() => mockJsonResponse({ error: 'Invalid draft' }, { status: 422 }))

    const { result } = renderHook(() => useInboxData(), { wrapper: createWrapper() })

    await waitFor(() => expect(result.current.isLoading).toBe(false))

    let thrownError = null

    await act(async () => {
      try {
        await result.current.updateIngestion(2, draftActions)
      } catch (error) {
        thrownError = error
      }
    })

    expect(globalThis.fetch).toHaveBeenLastCalledWith(
      '/api/inbox/2',
      expect.objectContaining({
        method: 'PATCH',
        body: JSON.stringify({ draft_actions: draftActions }),
      }),
    )
    expect(thrownError.message).toBe('Invalid draft')
    expect(result.current.pending).toEqual([{ id: 2, raw_text: 'edit this', draft_actions: [] }])
  })
})
